// Unit tests for the rules + question engine. Run with: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const E = require("../public/engine.js");

/** Small deterministic random number generator (mulberry32). */
function seeded(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const types = (res) => res.events.map((e) => e.type);

/** Ask a question and give a verdict. */
function ask(s, verdict, rng) {
  const item = E.nextQuestion(s, rng);
  const res = E.applyVerdict(s, verdict, rng);
  return { item, res };
}

test("5 correct in a row finishes Difficulty 1 and moves to Difficulty 2", () => {
  const s = E.createState();
  const rng = seeded(1);
  let last;
  for (let i = 0; i < 5; i++) last = ask(s, "correct", rng).res;
  assert.deepEqual(types(last), ["correct", "difficultyComplete"]);
  assert.equal(E.currentDifficulty(s).id, 2);
  assert.equal(s.status, "playing");
});

test("4 correct then a cross does not advance, and empties the streak", () => {
  const s = E.createState();
  const rng = seeded(2);
  for (let i = 0; i < 4; i++) ask(s, "correct", rng);
  assert.equal(s.streak, 4);
  const { res } = ask(s, "incorrect", rng);
  assert.deepEqual(types(res), ["incorrect"]);
  assert.equal(s.streak, 0);
  assert.equal(s.wrongInARow, 1, "the teacher is one step closer");
  assert.equal(E.currentDifficulty(s).id, 1);
});

test("there is no fixed number of questions: 5 in a row after mistakes still advances", () => {
  const s = E.createState();
  const rng = seeded(3);
  const pattern = ["correct", "incorrect", "correct", "correct", "incorrect", "correct", "correct", "correct", "correct", "correct"];
  let lastRes;
  for (const v of pattern) lastRes = ask(s, v, rng).res;
  assert.ok(types(lastRes).includes("difficultyComplete"));
  assert.equal(E.currentDifficulty(s).id, 2);
});

test("3 wrong in a row: the teacher catches the child and the stage repeats (Difficulty 1 stays Difficulty 1)", () => {
  const s = E.createState();
  const rng = seeded(4);
  assert.equal(ask(s, "incorrect", rng).res.events[0].wrongInARow, 1);
  assert.equal(ask(s, "incorrect", rng).res.events[0].wrongInARow, 2);
  const { res } = ask(s, "incorrect", rng);
  assert.deepEqual(types(res), ["incorrect", "repeatStage"]);
  const rep = res.events[1];
  assert.equal(rep.reason, "caught");
  assert.equal(rep.fromDifficulty, 1);
  assert.equal(rep.toDifficulty, 1);
  assert.equal(E.currentDifficulty(s).id, 1);
});

test("no lives: any number of mistakes never repeats the stage unless 3 come in a row", () => {
  const s = E.createState();
  const rng = seeded(5);
  for (let i = 0; i < 30; i++) {
    for (const v of ["incorrect", "incorrect", "correct"]) {
      const { res } = ask(s, v, rng);
      assert.ok(!types(res).includes("repeatStage"), "round " + i);
      s.streak = Math.min(s.streak, 3); // keep the stage going
    }
    assert.equal(s.wrongInARow, 0, "a correct answer lets the child get away");
  }
  assert.equal(E.currentDifficulty(s).id, 1);
});

test("counters reset when moving on to Difficulty 2", () => {
  const s = E.createState();
  const rng = seeded(6);
  ask(s, "incorrect", rng);
  for (let i = 0; i < 5; i++) ask(s, "correct", rng);
  assert.equal(E.currentDifficulty(s).id, 2);
  assert.equal(s.streak, 0);
  assert.equal(s.wrongInARow, 0);
  assert.deepEqual(s.missed, []);
});

test("counters reset when repeating a stage", () => {
  const s = E.createState();
  const rng = seeded(7);
  for (let i = 0; i < 3; i++) ask(s, "incorrect", rng);
  assert.equal(s.streak, 0);
  assert.equal(s.wrongInARow, 0);
  assert.deepEqual(s.missed, []);
});

test("failing Difficulty 2 goes back to the start of Difficulty 1", () => {
  const s = E.createState({ level: 1, difficulty: 2 });
  assert.equal(E.currentDifficulty(s).id, 2);
  const rng = seeded(8);
  for (let i = 0; i < 3; i++) ask(s, "incorrect", rng);
  assert.equal(E.currentDifficulty(s).id, 1);
  assert.equal(s.status, "playing");
  // and to finish the level they must complete D1 and then D2 again
  for (let i = 0; i < 5; i++) ask(s, "correct", rng);
  assert.equal(E.currentDifficulty(s).id, 2);
  let res;
  for (let i = 0; i < 5; i++) res = ask(s, "correct", rng).res;
  assert.deepEqual(types(res), ["correct", "levelComplete"]);
  assert.equal(s.status, "levelComplete");
});

test("completing Difficulty 2 completes the level, remembers it, and the next Play starts the next level", () => {
  const s = E.createState({ level: 1, difficulty: 2 });
  const rng = seeded(9);
  let res;
  for (let i = 0; i < 5; i++) res = ask(s, "correct", rng).res;
  assert.equal(s.status, "levelComplete");
  assert.deepEqual(res.events[1], { type: "levelComplete", level: 1, nextLevel: 2 });
  const p = E.toProgress(s);
  assert.deepEqual(p.completedLevels, [1]);
  assert.equal(p.level, 2, "saved position moves to the next level");
  assert.equal(p.difficulty, 1, "...at Difficulty 1");
  assert.throws(() => E.nextQuestion(s, rng) && E.applyVerdict(s, "correct", rng));
});

test("after the last level, the saved position stays on that level", () => {
  const s = E.createState({ level: 4, difficulty: 2 });
  const rng = seeded(18);
  let res;
  for (let i = 0; i < 5; i++) res = ask(s, "correct", rng).res;
  assert.deepEqual(res.events[1], { type: "levelComplete", level: 4, nextLevel: null });
  const p = E.toProgress(s);
  assert.equal(p.level, 4);
  assert.equal(p.difficulty, 1);
  assert.deepEqual(p.completedLevels, [4]);
});

test("there are four levels, each with two difficulties, with the pools from the brief", () => {
  assert.deepEqual(E.LEVELS.map((l) => l.id), [1, 2, 3, 4]);
  for (const l of E.LEVELS) assert.equal(l.difficulties.length, 2);
  const pool = (level, diff) => E.poolOf(E.createState({ level, difficulty: diff }));
  // Level 2: D1 lower case letter names, D2 consonant sounds
  assert.equal(pool(2, 1).map((i) => i.display).join(""), "abcdefghijklmnopqrstuvwxyz");
  assert.equal(pool(2, 2).map((i) => i.display).join(""), "bcdfghjklmnpqrstvwxyz");
  // Level 3: D1 consonant sounds, D2 vowel sounds (long and short)
  assert.equal(pool(3, 1).length, 21);
  assert.equal(pool(3, 2).length, 10);
  // Level 4: D1 vowel sounds, D2 short vowels in CVC words
  assert.deepEqual(pool(4, 1).map((i) => i.key), pool(3, 2).map((i) => i.key));
  assert.ok(pool(4, 2).length >= 30);
});

test("vowel sounds: plain letters on screen (no marks), long and short told apart by key, hint and picture word", () => {
  const v = E.poolOf(E.createState({ level: 3, difficulty: 2 }));
  assert.deepEqual(v.map((i) => i.display), ["a", "e", "i", "o", "u", "a", "e", "i", "o", "u"]);
  assert.ok(v.every((i) => /^[a-z]$/.test(i.display)), "nothing but plain letters is ever shown");
  assert.equal(new Set(v.map((i) => i.key)).size, 10, "keys are unique (the old marked keys are kept, so saved progress still matches)");
  assert.equal(v[0].key, "ā");
  assert.equal(v[0].spoken, "ay, cake");
  assert.equal(v[0].heard, "ay", "one sound, not repeated");
  assert.equal(v[0].hint, "long a: says “ay” as in cake");
  assert.equal(v[5].hint, "short a: says “aa” as in apple");
  assert.ok(v[0].slow, "sounds are spoken slowly so they stretch");
});

test("consonant sounds speak the sound and an example word, not the letter name", () => {
  const c = E.poolOf(E.createState({ level: 2, difficulty: 2 }));
  assert.equal(c.length, 21);
  assert.equal(c[0].display, "b");
  assert.equal(c[0].spoken, "buh, ball");
  assert.ok(!c.some((i) => "aeiou".includes(i.display)), "no vowels in the consonant list");
  assert.ok(c.every((i) => i.hint && i.spoken));
});

test("CVC words: three letters, consonant-vowel-consonant, each short vowel used, no repeats", () => {
  const w = E.poolOf(E.createState({ level: 4, difficulty: 2 })).map((i) => i.display);
  assert.equal(new Set(w).size, w.length);
  for (const word of w) {
    assert.match(word, /^[^aeiou][aeiou][^aeiou]$/, word);
  }
  for (const v of "aeiou") assert.ok(w.filter((x) => x[1] === v).length >= 6, "enough words with " + v);
  assert.equal(E.normalizeItem(w[0]).spoken, w[0], "a word is spoken as itself");
});

test("failing Difficulty 2 of a later level goes back to Difficulty 1 of that same level", () => {
  const s = E.createState({ level: 3, difficulty: 2 });
  const rng = seeded(19);
  for (let i = 0; i < 3; i++) ask(s, "incorrect", rng);
  assert.equal(E.currentLevel(s).id, 3);
  assert.equal(E.currentDifficulty(s).id, 1);
});

test("covered letters are tracked per level and difficulty", () => {
  const s = E.createState({ level: 2, difficulty: 1 });
  const rng = seeded(20);
  const { item } = ask(s, "correct", rng);
  assert.deepEqual(s.covered["2:1"], [item.key]);
  assert.equal(s.covered["1:2"], undefined);
});

test("on a repeat, items not covered yet come first", () => {
  // The child has covered A to T (20 letters). The uncovered ones are U V W X Y Z.
  const covered = "ABCDEFGHIJKLMNOPQRST".split("");
  const s = E.createState({ level: 1, difficulty: 1, covered: { "1:1": covered } });
  const rng = seeded(10);
  const uncovered = new Set("UVWXYZ".split(""));
  // Fail the stage (3 crosses), which is a "repeat".
  for (let i = 0; i < 3; i++) ask(s, "incorrect", rng);
  // After the repeat the next six questions must be exactly the uncovered letters.
  // (Answer wrong would re-queue, so answer correct but reset the streak so we do not move on.)
  const seen = [];
  for (let i = 0; i < 6; i++) {
    const item = E.nextQuestion(s, rng);
    seen.push(item.key);
    E.applyVerdict(s, "correct", rng);
    s.streak = 0;
  }
  assert.equal(new Set(seen).size, 6, "no letter repeated");
  for (const k of seen) assert.ok(uncovered.has(k), k + " should have been uncovered");
});

test("when every item is covered, questions come from the whole pool", () => {
  const all = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const s = E.createState({ level: 1, difficulty: 1, covered: { "1:1": all } });
  const rng = seeded(11);
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    seen.add(E.nextQuestion(s, rng).key);
    E.applyVerdict(s, "correct", rng);
    s.streak = 0;
  }
  assert.ok(seen.size > 20, "draws widely from the pool, saw " + seen.size);
});

test("a correct answer marks the item covered (once)", () => {
  const s = E.createState();
  const rng = seeded(12);
  const { item } = ask(s, "correct", rng);
  assert.deepEqual(s.covered["1:1"], [item.key]);
  const p = E.toProgress(s);
  assert.deepEqual(p.covered["1:1"], [item.key]);
  // A crossed item is not covered
  const second = ask(s, "incorrect", rng);
  assert.ok(!s.covered["1:1"].includes(second.item.key));
});

test("a missed item comes back after 3 to 5 other items (many random runs)", () => {
  const gaps = new Set();
  for (let seed = 1; seed <= 300; seed++) {
    const s = E.createState();
    const rng = seeded(seed * 7919);
    const missed = ask(s, "incorrect", rng).item.key;
    let others = 0;
    let returned = false;
    for (let i = 0; i < 12 && !returned; i++) {
      const { item } = ask(s, "correct", rng);
      s.streak = 0; // keep the stage going so only the spacing rule is tested
      if (item.key === missed) returned = true;
      else others++;
    }
    assert.ok(returned, "missed item must come back (seed " + seed + ")");
    assert.ok(others >= 3 && others <= 5, "gap was " + others + " (seed " + seed + ")");
    gaps.add(others);
  }
  assert.deepEqual([...gaps].sort(), [3, 4, 5], "all gap sizes 3, 4 and 5 occur");
});

test("example from the spec: missing the last letter asks 3 to 5 others, then it again", () => {
  // 25 letters covered, only Z left. The child misses Z.
  const covered = "ABCDEFGHIJKLMNOPQRSTUVWXY".split("");
  const s = E.createState({ level: 1, difficulty: 1, covered: { "1:1": covered } });
  const rng = seeded(13);
  const first = ask(s, "incorrect", rng).item;
  assert.equal(first.key, "Z", "Z is the only uncovered letter, so it is asked first");
  let others = 0;
  for (;;) {
    const { item } = ask(s, "correct", rng);
    s.streak = 0;
    if (item.key === "Z") break;
    others++;
    assert.ok(others <= 5, "Z should be back after at most 5 others");
  }
  assert.ok(others >= 3 && others <= 5, "gap was " + others);
});

test("the same item is never asked twice in a row, over thousands of random questions", () => {
  for (let seed = 1; seed <= 20; seed++) {
    const rng = seeded(seed);
    let s = E.createState();
    let prev = null;
    for (let i = 0; i < 1000; i++) {
      if (s.status === "levelComplete") {
        s = E.createState(E.toProgress(s));
        prev = null;
      }
      const item = E.nextQuestion(s, rng);
      if (prev !== null) assert.notEqual(item.key, prev, "repeat at step " + i + " seed " + seed);
      prev = item.key;
      E.applyVerdict(s, rng() < 0.6 ? "correct" : "incorrect", rng);
    }
  }
});

test("the same item is not asked straight after a 'Let's try again'", () => {
  const rng = seeded(14);
  const s = E.createState();
  let lastKey;
  for (let i = 0; i < 3; i++) lastKey = ask(s, "incorrect", rng).item.key;
  const next = E.nextQuestion(s, rng);
  assert.notEqual(next.key, lastKey);
});

test("tiny pools do not hang or crash", () => {
  const levels = [
    { id: 1, name: "Tiny", difficulties: [{ id: 1, name: "two", items: ["a", "b"] }, { id: 2, name: "one", items: ["z"] }] },
  ];
  const rng = seeded(15);
  const s = E.createState({}, levels);
  for (let i = 0; i < 50; i++) {
    E.nextQuestion(s, rng);
    E.applyVerdict(s, i % 3 === 0 ? "incorrect" : "correct", rng);
    if (s.status === "levelComplete") break;
  }
  const one = E.createState({ level: 1, difficulty: 2 }, levels);
  assert.equal(E.nextQuestion(one, rng).key, "z");
  E.applyVerdict(one, "incorrect", rng);
  assert.equal(E.nextQuestion(one, rng).key, "z"); // nothing else to ask
});

test("progress round-trips through toProgress and createState", () => {
  const s = E.createState();
  const rng = seeded(16);
  for (let i = 0; i < 5; i++) ask(s, "correct", rng); // now on D2
  ask(s, "correct", rng);
  const saved = JSON.parse(JSON.stringify(E.toProgress(s)));
  const back = E.createState(saved);
  assert.equal(E.currentDifficulty(back).id, 2);
  assert.equal(back.covered["1:1"].length, 5);
  assert.equal(back.covered["1:2"].length, 1);
  assert.equal(back.wrongInARow, 0);
  assert.equal(back.streak, 0);
});

test("a reloaded phone can resume the same question with the same streak and chase distance", () => {
  const s = E.createState();
  const rng = seeded(17);
  ask(s, "correct", rng);
  ask(s, "incorrect", rng);
  const item = E.nextQuestion(s, rng);
  const snap = JSON.parse(JSON.stringify(E.snapshotAttempt(s)));

  const fresh = E.createState(E.toProgress(s)); // what a reload rebuilds from the server
  assert.equal(fresh.wrongInARow, 0);
  const back = E.resumeAt(fresh, snap, item.key);
  assert.equal(back.key, item.key);
  assert.equal(fresh.wrongInARow, 1);
  assert.equal(fresh.streak, 0);
  assert.deepEqual(fresh.missed, s.missed);
  // and the verdict can now be applied as normal
  assert.deepEqual(types(E.applyVerdict(fresh, "correct", rng)), ["correct"]);
  assert.equal(E.resumeAt(fresh, snap, "not-an-item"), null);
});

test("items carry a spoken form: letter names like 'ay' and 'bee'", () => {
  const items = E.poolOf(E.createState());
  assert.equal(items.length, 26);
  assert.equal(items[0].display, "A");
  assert.equal(items[0].spoken, "ay");
  assert.equal(items[1].spoken, "bee");
  assert.equal(E.normalizeItem("w").spoken, "double you");
  assert.equal(E.normalizeItem({ display: "cat", spoken: "kat" }).spoken, "kat");
});

test("every item in every level has a picture clue for when a child is stuck", () => {
  for (const level of E.LEVELS) {
    for (const diff of level.difficulties) {
      const pool = E.poolOf(E.createState({ level: level.id, difficulty: diff.id }));
      for (const it of pool) assert.ok(it.clue, `level ${level.id} difficulty ${diff.id} item ${it.display} has no clue`);
    }
  }
  assert.equal(E.normalizeItem("H").clue, "🐎");
  assert.equal(E.normalizeItem("a").clue, "🍎");
});

test("the example word in a sound matches its picture clue", () => {
  const b = E.poolOf(E.createState({ level: 2, difficulty: 2 }))[0];
  assert.equal(b.spoken, "buh, ball");
  assert.equal(b.clue, "⚽");
});

test("level config is data-driven: unknown saved level/difficulty fall back safely", () => {
  const s = E.createState({ level: 99, difficulty: 99 });
  assert.equal(E.currentLevel(s).id, 1);
  assert.equal(E.currentDifficulty(s).id, 1);
});

test("sound stages are marked so the game can show 'say the sound', and letter-name stages are not", () => {
  const modes = E.LEVELS.map((l) => l.difficulties.map((d) => d.mode || "name").join("/"));
  assert.deepEqual(modes, ["name/name", "name/sound", "sound/sound", "sound/name"]);
  const b = E.poolOf(E.createState({ level: 2, difficulty: 2 }))[0];
  assert.equal(b.say, "buh");
  assert.equal(b.example, "ball");
});

test("listening questions: three different choices, the right one included, never two that sound alike", () => {
  const rng = seeded(31);
  let asked = 0, listened = 0;
  for (const level of E.LEVELS) for (const diff of level.difficulties) {
    assert.ok(diff.listen, `level ${level.id} difficulty ${diff.id} has listening config`);
    const s = E.createState({ level: level.id, difficulty: diff.id });
    for (let i = 0; i < 400; i++) {
      const it = E.nextQuestion(s, rng); asked++;
      s.streak = 0;
      assert.ok(["say", "listen"].includes(it.kind));
      if (!it.listen) { E.applyVerdict(s, "correct", rng); continue; }
      listened++;
      assert.equal(it.choices.length, 3);
      assert.equal(new Set(it.choices.map((c) => c.key)).size, 3, "choices are different");
      assert.ok(it.choices.some((c) => c.key === it.key), "the right answer is among them");
      const group = diff.listen.group;
      const groups = it.choices.map((c) => group(c));
      assert.equal(new Set(it.choices.map((c) => c.display)).size, 3, "no two tiles look the same");
      assert.equal(new Set(groups).size, 3, `choices ${it.choices.map((c) => c.display)} sound alike`);
      assert.ok(it.prompt && it.heard);
      E.applyVerdict(s, "correct", rng);
    }
  }
  const rate = listened / asked;
  assert.ok(rate > 0.25 && rate < 0.5, "about a third to a half are tap questions, the rest say-it: " + rate);
});

test("letters that sound alike are never offered together (B D P T V, M N, F S...)", () => {
  const rng = seeded(32);
  const s = E.createState({ level: 1, difficulty: 1 });
  for (let i = 0; i < 300; i++) {
    const item = E.poolOf(s)[i % 26];
    const ch = E.listenChoices(s, item, rng).map((c) => c.key).join("");
    for (const bad of ["BD", "DB", "BP", "PB", "TD", "DT", "MN", "NM", "FS", "SF", "BV", "VB", "CZ", "ZC", "BT"]) {
      const letters = ch.split("");
      assert.ok(!(letters.includes(bad[0]) && letters.includes(bad[1])), `${ch} has similar-sounding ${bad}`);
    }
  }
});

test("tiny pools just skip listening", () => {
  const levels = [{ id: 1, name: "T", difficulties: [{ id: 1, name: "t", items: ["a", "b"], listen: { prompt: "x", group: (it) => it.key } }] }];
  const s = E.createState({}, levels), rng = seeded(33);
  for (let i = 0; i < 50; i++) { const it = E.nextQuestion(s, rng); assert.ok(!it.listen); E.applyVerdict(s, "incorrect", rng); if (s.status !== "playing") break; }
});

test("mix and match: say-it and listen questions both appear, and never two tap questions in a row", () => {
  const rng = seeded(41), kinds = { say: 0, listen: 0 };
  const s = E.createState({ level: 1, difficulty: 1 });
  let prevTap = false;
  for (let i = 0; i < 600; i++) {
    const it = E.nextQuestion(s, rng); kinds[it.kind]++;
    assert.ok(["say", "listen"].includes(it.kind), "only say-it and listen questions exist");
    assert.ok(!(prevTap && it.listen), "two tap questions in a row at " + i);
    prevTap = it.listen; s.streak = 0; E.applyVerdict(s, "correct", rng);
  }
  assert.ok(kinds.say > kinds.listen, "more say-it than listening: " + JSON.stringify(kinds));
  assert.ok(kinds.listen > 60, "listening is common enough: " + JSON.stringify(kinds));
});

test("in the letter stages the game says the letter's name spelled out and asks 'Which letter is this?'", () => {
  const rng = seeded(44), s = E.createState({ level: 1, difficulty: 1 });
  let seen = 0;
  for (let i = 0; i < 200 && seen < 5; i++) {
    const it = E.nextQuestion(s, rng);
    if (it.listen) { seen++; assert.equal(it.prompt, "Which letter is this?"); assert.equal(it.ask, it.heard + ". Which letter is this?"); }
    s.streak = 0; E.applyVerdict(s, "correct", rng);
  }
  assert.ok(seen >= 5);
  assert.equal(E.normalizeItem("S").heard, "ess");
});


test("a vowel listening question never offers two tiles that both read 'a' (long a and short a)", () => {
  const rng = seeded(43), s = E.createState({ level: 3, difficulty: 2 });
  for (const it of E.poolOf(s)) for (let i = 0; i < 50; i++) {
    const ch = E.listenChoices(s, it, rng);
    assert.equal(new Set(ch.map((c) => c.display)).size, 3);
  }
});

test("the first question of every stage is a listening one, and never more than two say-it questions in a row", () => {
  for (const level of E.LEVELS) for (const diff of level.difficulties) {
    const rng = seeded(50 + level.id * 10 + diff.id), s = E.createState({ level: level.id, difficulty: diff.id });
    assert.ok(E.nextQuestion(s, rng).listen, "first question of level " + level.id + " difficulty " + diff.id);
    E.applyVerdict(s, "correct", rng);
    let sayRun = 0;
    for (let i = 0; i < 300; i++) {
      const it = E.nextQuestion(s, rng); sayRun = it.listen ? 0 : sayRun + 1;
      assert.ok(sayRun <= 2, "three say-it questions in a row");
      s.streak = 0; E.applyVerdict(s, "correct", rng);
    }
  }
  // a repeated stage starts with a listening question again
  const rng = seeded(60), s = E.createState();
  for (let i = 0; i < 3; i++) { E.nextQuestion(s, rng); E.applyVerdict(s, "incorrect", rng); }
  assert.ok(E.nextQuestion(s, rng).listen);
});
