// API tests: accounts, login lockout, progress, and the teacher checkpoint/verdict flow.
const test = require("node:test");
const assert = require("node:assert/strict");
const os = require("os");
const path = require("path");
const fs = require("fs");
const Database = require("better-sqlite3");
const { createApp } = require("../server.js");

let server, base;
test.before(async () => {
  const { app } = createApp({ dbPath: ":memory:", adminPassword: "secret" });
  await new Promise((resolve) => (server = app.listen(0, "127.0.0.1", resolve)));
  base = "http://127.0.0.1:" + server.address().port;
});
test.after(() => server.close());

async function call(method, url, { body, token, admin } = {}) {
  const headers = { "Content-Type": "application/json" };
  if (token) headers.Authorization = "Bearer " + token;
  if (admin !== undefined) headers["X-Admin-Password"] = admin;
  const res = await fetch(base + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => ({})) };
}
const register = (username, pin, avatar = "boy") => call("POST", "/api/register", { body: { username, pin, avatar } });

test("register validates input, stores the boy or girl avatar, and names are unique", async () => {
  assert.equal((await register("ab", "1234")).status, 400);
  assert.equal((await register("Asha!", "1234")).status, 400);
  assert.equal((await register("Asha", "12")).status, 400);
  assert.equal((await register("Asha", "abcd")).status, 400);
  assert.equal((await register("Asha", "1234", "dragon")).status, 400, "only boy or girl");

  const ok = await register("Asha", "1234", "girl");
  assert.equal(ok.status, 200);
  assert.equal(ok.json.username, "Asha");
  assert.equal(ok.json.avatar, "girl");
  assert.equal(ok.json.accountId, undefined, "children are known by their name now, not an ID");
  assert.ok(ok.json.token);

  const dup = await register("asha", "9999");
  assert.equal(dup.status, 409, "names are unique, ignoring case");
});

test("login works with the right PIN, fails with the wrong one, and brings back the avatar", async () => {
  await register("Ravi", "4321", "boy");
  const bad = await call("POST", "/api/login", { body: { username: "Ravi", pin: "0000" } });
  assert.equal(bad.status, 401);
  const good = await call("POST", "/api/login", { body: { username: "ravi", pin: "4321" } });
  assert.equal(good.status, 200);
  assert.equal(good.json.username, "Ravi");
  assert.equal(good.json.avatar, "boy");
  const me = await call("GET", "/api/me", { token: good.json.token });
  assert.equal(me.status, 200);
  assert.equal(me.json.username, "Ravi");
});

test("5 wrong PINs lock the name for a while, even for the right PIN", async () => {
  await register("Lock", "1111");
  for (let i = 0; i < 4; i++) {
    assert.equal((await call("POST", "/api/login", { body: { username: "Lock", pin: "2222" } })).status, 401);
  }
  const fifth = await call("POST", "/api/login", { body: { username: "Lock", pin: "2222" } });
  assert.equal(fifth.status, 429);
  const right = await call("POST", "/api/login", { body: { username: "Lock", pin: "1111" } });
  assert.equal(right.status, 429);
  assert.ok(right.json.retryAfter > 0 && right.json.retryAfter <= 60);
});

test("logout ends the session token", async () => {
  const r = await register("Gone", "5555");
  assert.equal((await call("POST", "/api/logout", { token: r.json.token })).status, 200);
  assert.equal((await call("GET", "/api/me", { token: r.json.token })).status, 401);
  assert.equal((await call("GET", "/api/me")).status, 401);
});

test("progress is saved and comes back on the next login", async () => {
  const r = await register("Saver", "7777");
  const progress = { level: 1, difficulty: 2, covered: { "1:1": ["A", "B"], "1:2": ["a"] }, completedLevels: [], coins: 37 };
  assert.equal((await call("POST", "/api/progress", { token: r.json.token, body: progress })).status, 200);
  const again = await call("POST", "/api/login", { body: { username: "Saver", pin: "7777" } });
  assert.deepEqual(again.json.progress, progress);
  assert.equal((await call("POST", "/api/progress", { token: r.json.token, body: { level: "x" } })).status, 400);
});

test("teacher endpoints need the admin password", async () => {
  assert.equal((await call("GET", "/api/children?names=asha")).status, 401);
  assert.equal((await call("GET", "/api/children?names=asha", { admin: "nope" })).status, 401);
  assert.equal((await call("POST", "/api/admin/check", { admin: "secret" })).status, 200);
});

test("checkpoint flow by username: only the chosen child gets the verdict, and it is never lost", async () => {
  const a = (await register("ChildA", "1000", "girl")).json;
  const b = (await register("ChildB", "2000")).json;

  // Unknown name and not-waiting child; names are case-insensitive
  let list = await call("GET", "/api/children?names=CHILDa,childb,nobody", { admin: "secret" });
  assert.equal(list.json.children.childa.exists, true);
  assert.equal(list.json.children.childa.username, "ChildA", "the real spelling comes back");
  assert.equal(list.json.children.childa.avatar, "girl");
  assert.equal(list.json.children.childa.waiting, false);
  assert.equal(list.json.children.nobody.exists, false);
  let v = await call("POST", "/api/verdict", { admin: "secret", body: { username: "childa", verdict: "correct" } });
  assert.equal(v.status, 409, "cannot tick a child who is not waiting");
  v = await call("POST", "/api/verdict", { admin: "secret", body: { username: "nobody", verdict: "correct" } });
  assert.equal(v.status, 404);

  // Both children reach a book
  const attempt = { streak: 2, wrongInARow: 1, missed: [{ key: "Q", wait: 2 }], lastKey: "B" };
  await call("POST", "/api/checkpoint", { token: a.token, body: { cpId: "aaaaaa1", item: "B", attempt } });
  await call("POST", "/api/checkpoint", { token: b.token, body: { cpId: "bbbbbb1", item: "k", hint: "says “kuh” as in kite" } });
  list = await call("GET", "/api/children?names=childa,childb", { admin: "secret" });
  assert.equal(list.json.children.childa.waiting, true);
  assert.equal(list.json.children.childa.item, "B");
  assert.equal(list.json.children.childb.hint, "says “kuh” as in kite", "the teacher sees what to listen for");

  // Teacher ticks A only
  v = await call("POST", "/api/verdict", { admin: "secret", body: { username: "ChildA", verdict: "correct" } });
  assert.equal(v.status, 200);
  assert.equal((await call("POST", "/api/verdict", { admin: "secret", body: { username: "ChildA", verdict: "incorrect" } })).status, 409, "second tap is refused");

  let sa = await call("GET", "/api/checkpoint/status", { token: a.token });
  const sb = await call("GET", "/api/checkpoint/status", { token: b.token });
  assert.equal(sa.json.verdict, "correct");
  assert.equal(sb.json.verdict, null, "B is still waiting");

  // The verdict survives a dropped response: polling again still sees it, and so does a reload
  sa = await call("GET", "/api/checkpoint/status", { token: a.token });
  assert.equal(sa.json.verdict, "correct");
  const me = await call("GET", "/api/me", { token: a.token });
  assert.equal(me.json.checkpoint.item, "B");
  assert.equal(me.json.checkpoint.verdict, "correct");
  assert.deepEqual(me.json.checkpoint.attempt, attempt, "attempt snapshot comes back for resuming");

  // Re-sending the same checkpoint does not wipe the verdict
  const again = await call("POST", "/api/checkpoint", { token: a.token, body: { cpId: "aaaaaa1", item: "B" } });
  assert.equal(again.json.verdict, "correct");

  // Ack consumes it; a stale ack for another checkpoint does not
  await call("POST", "/api/checkpoint/ack", { token: a.token, body: { cpId: "other999" } });
  assert.equal((await call("GET", "/api/checkpoint/status", { token: a.token })).json.verdict, "correct");
  await call("POST", "/api/checkpoint/ack", { token: a.token, body: { cpId: "aaaaaa1" } });
  sa = await call("GET", "/api/checkpoint/status", { token: a.token });
  assert.deepEqual(sa.json, { cpId: null, verdict: null });

  // Next checkpoint for A: teacher can answer again
  await call("POST", "/api/checkpoint", { token: a.token, body: { cpId: "aaaaaa2", item: "C" } });
  v = await call("POST", "/api/verdict", { admin: "secret", body: { username: "childa", verdict: "incorrect" } });
  assert.equal(v.status, 200);
  assert.equal((await call("GET", "/api/checkpoint/status", { token: a.token })).json.verdict, "incorrect");
});

test("an existing database from before avatars is upgraded and its children keep working as boys", () => {
  const file = path.join(os.tmpdir(), "khel-old-" + process.pid + ".db");
  const old = new Database(file);
  old.exec(`CREATE TABLE accounts (id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    pin_salt TEXT NOT NULL, pin_hash TEXT NOT NULL, account_id TEXT NOT NULL UNIQUE, progress TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL);
    INSERT INTO accounts (username, pin_salt, pin_hash, account_id, created_at) VALUES ('Old', 's', 'h', 'ABCD', 1);`);
  old.close();
  const { db } = createApp({ dbPath: file });
  assert.equal(db.prepare("SELECT avatar FROM accounts WHERE username = 'Old'").get().avatar, "boy");
  db.close();
  for (const f of [file, file + "-wal", file + "-shm"]) fs.rmSync(f, { force: true });
});
