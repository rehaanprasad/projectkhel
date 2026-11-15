/*
 * Project Khel: tiny server.
 *
 * It exists only because accounts, progress and the teacher's tick/cross have to
 * reach other devices. Accounts and progress live in SQLite; the short-lived
 * "waiting at a checkpoint" state and verdicts live in memory.
 *
 *   npm install && npm start        (PORT and ADMIN_PASSWORD are optional env vars)
 */
"use strict";

const path = require("path");
const os = require("os");
const crypto = require("crypto");
const express = require("express");
const Database = require("better-sqlite3");

// ------------------------------------------------------------------ settings

const ID_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0 O 1 I
const ID_LENGTH = 4;
const MAX_LOGIN_FAILURES = 5;
const LOCKOUT_MS = 60 * 1000;
const SESSION_DAYS = 30;

function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(__dirname, "khel.db");
  const adminPassword = options.adminPassword || process.env.ADMIN_PASSWORD || "teacher";

  // ------------------------------------------------------------------ database

  const db = new Database(dbPath);
  db.pragma("journal_mode = WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS accounts (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      username   TEXT NOT NULL UNIQUE COLLATE NOCASE,
      pin_salt   TEXT NOT NULL,
      pin_hash   TEXT NOT NULL,
      account_id TEXT NOT NULL UNIQUE,
      progress   TEXT NOT NULL DEFAULT '{}',
      created_at INTEGER NOT NULL,
      avatar     TEXT NOT NULL DEFAULT 'boy'
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      account    INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL
    );
  `);
  // Databases made before avatars existed get the column added; their children keep the boy.
  if (!db.prepare("PRAGMA table_info(accounts)").all().some((c) => c.name === "avatar"))
    db.exec("ALTER TABLE accounts ADD COLUMN avatar TEXT NOT NULL DEFAULT 'boy'");

  const q = {
    byUsername: db.prepare("SELECT * FROM accounts WHERE username = ?"),
    byAccountId: db.prepare("SELECT * FROM accounts WHERE account_id = ?"),
    insertAccount: db.prepare(
      "INSERT INTO accounts (username, pin_salt, pin_hash, account_id, created_at, avatar) VALUES (?, ?, ?, ?, ?, ?)"
    ),
    saveProgress: db.prepare("UPDATE accounts SET progress = ? WHERE id = ?"),
    insertSession: db.prepare("INSERT INTO sessions (token_hash, account, created_at) VALUES (?, ?, ?)"),
    sessionAccount: db.prepare(
      "SELECT a.* FROM sessions s JOIN accounts a ON a.id = s.account WHERE s.token_hash = ? AND s.created_at > ?"
    ),
    deleteSession: db.prepare("DELETE FROM sessions WHERE token_hash = ?"),
    purgeSessions: db.prepare("DELETE FROM sessions WHERE created_at <= ?"),
  };

  // ------------------------------------------------------------------- helpers

  const sha256 = (s) => crypto.createHash("sha256").update(s).digest("hex");

  function scrypt(pin, salt) {
    return new Promise((resolve, reject) =>
      crypto.scrypt(pin, salt, 32, (err, key) => (err ? reject(err) : resolve(key.toString("hex"))))
    );
  }

  async function pinMatches(pin, saltHex, hashHex) {
    const got = Buffer.from(await scrypt(pin, saltHex), "hex");
    const want = Buffer.from(hashHex, "hex");
    return got.length === want.length && crypto.timingSafeEqual(got, want);
  }

  function safeEqual(a, b) {
    const ha = crypto.createHash("sha256").update(String(a)).digest();
    const hb = crypto.createHash("sha256").update(String(b)).digest();
    return crypto.timingSafeEqual(ha, hb);
  }

  function newAccountId() {
    for (let tries = 0; tries < 1000; tries++) {
      let id = "";
      for (let i = 0; i < ID_LENGTH; i++) id += ID_ALPHABET[crypto.randomInt(ID_ALPHABET.length)];
      if (!q.byAccountId.get(id)) return id;
    }
    throw new Error("Could not generate a unique account ID");
  }

  function startSession(accountRowId) {
    const token = crypto.randomBytes(24).toString("hex");
    q.insertSession.run(sha256(token), accountRowId, Date.now());
    return token;
  }

  function parseProgress(row) {
    try {
      return JSON.parse(row.progress) || {};
    } catch {
      return {};
    }
  }

  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

  // Login attempt limiter: 5 failures per username, then a 60 second lockout.
  const attempts = new Map(); // lower-case username -> { fails, lockedUntil }
  function lockedFor(username) {
    const a = attempts.get(username);
    if (a && a.lockedUntil > Date.now()) return Math.ceil((a.lockedUntil - Date.now()) / 1000);
    return 0;
  }
  function recordFailure(username) {
    const a = attempts.get(username) || { fails: 0, lockedUntil: 0 };
    if (a.lockedUntil && a.lockedUntil <= Date.now()) {
      a.fails = 0;
      a.lockedUntil = 0;
    }
    a.fails += 1;
    if (a.fails >= MAX_LOGIN_FAILURES) a.lockedUntil = Date.now() + LOCKOUT_MS;
    attempts.set(username, a);
  }

  // The teacher's admin-password attempts are limited too (per IP).
  const adminFails = new Map(); // ip -> { fails, lockedUntil }
  function adminLocked(ip) {
    const a = adminFails.get(ip);
    return a && a.lockedUntil > Date.now() ? Math.ceil((a.lockedUntil - Date.now()) / 1000) : 0;
  }

  // ----------------------------------------------------- checkpoint (in memory)
  //
  // One record per child (keyed by account ID code) while they are at a book:
  //   { cpId, item, attempt, verdict: null | "correct" | "incorrect", since }
  // The child makes up cpId, so re-sending the same checkpoint is harmless, and a
  // verdict stays on the record until the child acknowledges it. That way a dropped
  // response can never lose a verdict.
  const checkpoints = new Map();

  // --------------------------------------------------------------------- routes

  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));

  // Child auth: Authorization: Bearer <token>
  function requireChild(req, res, next) {
    const m = /^Bearer ([a-f0-9]{48})$/.exec(req.get("Authorization") || "");
    const row = m && q.sessionAccount.get(sha256(m[1]), Date.now() - SESSION_DAYS * 86400e3);
    if (!row) return res.status(401).json({ error: "Please log in again." });
    req.account = row;
    req.token = m[1];
    next();
  }

  // Teacher auth: X-Admin-Password
  function requireTeacher(req, res, next) {
    const wait = adminLocked(req.ip);
    if (wait) return res.status(429).json({ error: "Too many tries. Wait " + wait + " seconds.", retryAfter: wait });
    if (!safeEqual(req.get("X-Admin-Password") || "", adminPassword)) {
      const a = adminFails.get(req.ip) || { fails: 0, lockedUntil: 0 };
      if (a.lockedUntil && a.lockedUntil <= Date.now()) a.fails = 0;
      a.fails += 1;
      if (a.fails >= 10) a.lockedUntil = Date.now() + LOCKOUT_MS;
      adminFails.set(req.ip, a);
      return res.status(401).json({ error: "Wrong teacher password." });
    }
    adminFails.delete(req.ip);
    next();
  }

  // The username is what children and teachers see and type. account_id stays internal (it keys checkpoints).
  const accountView = (row) => ({
    username: row.username,
    avatar: row.avatar === "girl" ? "girl" : "boy",
    progress: parseProgress(row),
  });

  // ---- accounts

  app.post(
    "/api/register",
    wrap(async (req, res) => {
      const { username, pin, avatar } = req.body || {};
      if (typeof username !== "string" || !/^[A-Za-z0-9]{3,16}$/.test(username))
        return res.status(400).json({ error: "Name must be 3 to 16 letters or numbers." });
      if (typeof pin !== "string" || !/^\d{4}$/.test(pin))
        return res.status(400).json({ error: "PIN must be 4 numbers." });
      if (avatar !== "boy" && avatar !== "girl") return res.status(400).json({ error: "Pick a boy or a girl." });
      if (q.byUsername.get(username)) return res.status(409).json({ error: "That name is taken. Try another." });

      const salt = crypto.randomBytes(16).toString("hex");
      const hash = await scrypt(pin, salt);
      let row;
      try {
        const accountId = newAccountId();
        q.insertAccount.run(username, salt, hash, accountId, Date.now(), avatar);
        row = q.byAccountId.get(accountId);
      } catch (e) {
        if (String(e.code).startsWith("SQLITE_CONSTRAINT"))
          return res.status(409).json({ error: "That name is taken. Try another." });
        throw e;
      }
      res.json({ ...accountView(row), token: startSession(row.id) });
    })
  );

  app.post(
    "/api/login",
    wrap(async (req, res) => {
      const { username, pin } = req.body || {};
      if (typeof username !== "string" || typeof pin !== "string" || username.length > 40 || pin.length > 10)
        return res.status(400).json({ error: "Type your name and PIN." });
      const key = username.toLowerCase();
      const wait = lockedFor(key);
      if (wait)
        return res.status(429).json({ error: "Too many tries. Please wait " + wait + " seconds.", retryAfter: wait });

      const row = q.byUsername.get(username);
      // Do the same amount of work whether or not the name exists.
      const ok = row
        ? await pinMatches(pin, row.pin_salt, row.pin_hash)
        : (await scrypt(pin, "0".repeat(32)), false);
      if (!ok) {
        recordFailure(key);
        const left = lockedFor(key);
        return res
          .status(left ? 429 : 401)
          .json({ error: left ? "Too many tries. Please wait " + left + " seconds." : "Name or PIN is not right.", retryAfter: left || undefined });
      }
      attempts.delete(key);
      q.purgeSessions.run(Date.now() - SESSION_DAYS * 86400e3);
      res.json({ ...accountView(row), token: startSession(row.id) });
    })
  );

  app.post("/api/logout", requireChild, (req, res) => {
    q.deleteSession.run(sha256(req.token));
    res.json({ ok: true });
  });

  app.get("/api/me", requireChild, (req, res) => {
    const cp = checkpoints.get(req.account.account_id);
    res.json({
      ...accountView(req.account),
      // If the child was waiting at a book when the page closed, this lets them resume there.
      checkpoint: cp ? { cpId: cp.cpId, item: cp.item, attempt: cp.attempt, verdict: cp.verdict } : null,
    });
  });

  // ---- progress

  function cleanProgress(body) {
    const level = Number(body.level);
    const difficulty = Number(body.difficulty);
    if (!Number.isInteger(level) || level < 1 || level > 99) return null;
    if (!Number.isInteger(difficulty) || difficulty < 1 || difficulty > 99) return null;
    const covered = {};
    const src = body.covered && typeof body.covered === "object" ? body.covered : {};
    for (const [k, v] of Object.entries(src).slice(0, 100)) {
      if (!/^\d{1,2}:\d{1,2}$/.test(k) || !Array.isArray(v)) continue;
      covered[k] = [...new Set(v.filter((x) => typeof x === "string" && x.length > 0 && x.length <= 16))].slice(0, 500);
    }
    const completedLevels = Array.isArray(body.completedLevels)
      ? [...new Set(body.completedLevels.filter((n) => Number.isInteger(n) && n >= 1 && n <= 99))]
      : [];
    const coins = Number.isInteger(body.coins) && body.coins >= 0 && body.coins <= 1e7 ? body.coins : 0;
    return { level, difficulty, covered, completedLevels, coins };
  }

  app.post("/api/progress", requireChild, (req, res) => {
    const progress = cleanProgress(req.body || {});
    if (!progress) return res.status(400).json({ error: "Bad progress." });
    q.saveProgress.run(JSON.stringify(progress), req.account.id);
    res.json({ ok: true });
  });

  // ---- child at a checkpoint

  function cleanAttempt(a) {
    if (!a || typeof a !== "object") return null;
    const int = (n, lo, hi) => (Number.isInteger(n) && n >= lo && n <= hi ? n : null);
    const streak = int(a.streak, 0, 99);
    const wrongInARow = int(a.wrongInARow, 0, 99);
    if (streak === null || wrongInARow === null) return null;
    const missed = (Array.isArray(a.missed) ? a.missed : [])
      .filter((m) => m && typeof m.key === "string" && m.key.length <= 16 && Number.isInteger(m.wait))
      .slice(0, 30)
      .map((m) => ({ key: m.key, wait: Math.max(0, Math.min(10, m.wait)) }));
    const lastKey = typeof a.lastKey === "string" && a.lastKey.length <= 16 ? a.lastKey : null;
    return { streak, wrongInARow, missed, lastKey };
  }

  app.post("/api/checkpoint", requireChild, (req, res) => {
    const { cpId, item, attempt } = req.body || {};
    if (typeof cpId !== "string" || !/^[A-Za-z0-9]{6,40}$/.test(cpId))
      return res.status(400).json({ error: "Bad checkpoint." });
    if (typeof item !== "string" || item.length === 0 || item.length > 16)
      return res.status(400).json({ error: "Bad item." });
    // Optional note for the teacher about what to listen for, e.g. says "buh" as in ball.
    const hint = typeof req.body.hint === "string" ? req.body.hint.slice(0, 80) : "";
    const label = typeof req.body.label === "string" ? req.body.label.slice(0, 16) : ""; // what the teacher sees (the plain letter or word)
    const id = req.account.account_id;
    const existing = checkpoints.get(id);
    if (!existing || existing.cpId !== cpId) {
      checkpoints.set(id, { cpId, item, label, hint, attempt: cleanAttempt(attempt), verdict: null, since: Date.now() });
    }
    res.json({ ok: true, verdict: checkpoints.get(id).verdict });
  });

  // Poll every second. Does not clear the verdict: the child confirms with /ack.
  app.get("/api/checkpoint/status", requireChild, (req, res) => {
    const cp = checkpoints.get(req.account.account_id);
    res.json(cp ? { cpId: cp.cpId, verdict: cp.verdict } : { cpId: null, verdict: null });
  });

  // The child has received and applied the verdict: now it is consumed (cleared).
  app.post("/api/checkpoint/ack", requireChild, (req, res) => {
    const cp = checkpoints.get(req.account.account_id);
    if (cp && cp.cpId === (req.body || {}).cpId) checkpoints.delete(req.account.account_id);
    res.json({ ok: true });
  });

  // ---- teacher

  app.post("/api/admin/check", requireTeacher, (req, res) => res.json({ ok: true }));

  // Teachers add children by username (unique, case-insensitive). Results are keyed by the lower-case name.
  app.get("/api/children", requireTeacher, (req, res) => {
    const names = String(req.query.names || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[a-z0-9]{3,16}$/.test(s))
      .slice(0, 300);
    const out = {};
    for (const name of names) {
      const row = q.byUsername.get(name);
      const cp = row ? checkpoints.get(row.account_id) : null;
      const waiting = !!cp && cp.verdict === null;
      out[name] = { exists: !!row, username: row ? row.username : null, avatar: row ? row.avatar : null, waiting, item: waiting ? cp.label || cp.item : null, hint: waiting ? cp.hint : "" };
    }
    res.json({ children: out });
  });

  app.post("/api/verdict", requireTeacher, (req, res) => {
    const username = String((req.body || {}).username || "");
    const verdict = (req.body || {}).verdict;
    if (verdict !== "correct" && verdict !== "incorrect") return res.status(400).json({ error: "Bad verdict." });
    const row = /^[A-Za-z0-9]{3,16}$/.test(username) ? q.byUsername.get(username) : null;
    if (!row) return res.status(404).json({ error: "No child with that name." });
    const cp = checkpoints.get(row.account_id);
    if (!cp || cp.verdict !== null) return res.status(409).json({ error: "That child is not waiting." });
    cp.verdict = verdict;
    res.json({ ok: true });
  });

  // ---- static front end

  app.use(
    express.static(path.join(__dirname, "public"), {
      setHeaders(res) {
        res.setHeader("Cache-Control", "no-cache");
      },
    })
  );

  app.use("/api", (req, res) => res.status(404).json({ error: "Not found." }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err && err.type === "entity.parse.failed") return res.status(400).json({ error: "Bad request." });
    console.error(err);
    res.status(500).json({ error: "Something went wrong. Please try again." });
  });

  return { app, db, checkpoints };
}

// ------------------------------------------------------------------ start up

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const n of list || []) if (n.family === "IPv4" && !n.internal) out.push(n.address);
  }
  return out;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const { app } = createApp();
  app.listen(port, "0.0.0.0", () => {
    console.log("Project Khel is running.");
    console.log("  On this computer:  http://localhost:" + port);
    for (const ip of lanAddresses()) console.log("  On phones (same Wi-Fi):  http://" + ip + ":" + port);
    if (!process.env.ADMIN_PASSWORD) console.log('  Teacher password: "teacher" (set ADMIN_PASSWORD to change it)');
  });
}

module.exports = { createApp };
