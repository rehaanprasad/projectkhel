/*
 * Project Khel: rules + question engine.
 *
 * PURE LOGIC ONLY. No DOM, no canvas, no audio, no network, no timers.
 * It runs in the browser (loaded by index.html as window.KhelEngine) and in
 * Node (unit tests, and later a Unity/Godot port can copy the rules from here).
 *
 * Everything that varies between levels lives in the LEVELS config below, so
 * more levels can be added as data without touching the engine.
 *
 * Flow the renderer follows:
 *   state = createState(savedProgress)
 *   item  = nextQuestion(state)               // show the book with item.display
 *   ...teacher taps tick or cross...
 *   res   = applyVerdict(state, "correct" | "incorrect")
 *   for (ev of res.events) animate(ev)        // see the event list on applyVerdict
 *   save  = toProgress(state)                 // POST /api/progress
 *   if (state.status === "levelComplete") showCelebration()
 *   else item = nextQuestion(state)
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KhelEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------------------------------------------------------------- config

  /** The numbers from the spec, in one place so they are easy to tune. */
  const RULES = {
    STREAK_GOAL: 5, // correct answers in a row that complete a difficulty
    MAX_WRONG_IN_A_ROW: 3, // this many crosses in a row: the teacher catches the child and the stage repeats
    MISS_GAP_MIN: 3, // a missed item returns after this many other items...
    MISS_GAP_MAX: 5, // ...up to this many
    LISTEN_CHANCE: 0.35, // chance that a question is "listen and tap the right one"
    MAX_SAY_RUN: 2, // ...but after this many "say it" questions in a row the next one is always a listening one
    // (Two tap questions never come one after the other, so most questions are still "say it".)
  };

  /**
   * Spoken names for letters. The renderer passes `spoken` to speechSynthesis
   * after a miss, so "ay" is used instead of "A" (which can be read as the word "a").
   */
  const LETTER_NAMES = {
    a: "ay", b: "bee", c: "see", d: "dee", e: "ee", f: "eff", g: "jee",
    h: "aitch", i: "eye", j: "jay", k: "kay", l: "el", m: "em", n: "en",
    o: "oh", p: "pee", q: "cue", r: "ar", s: "ess", t: "tee", u: "you",
    v: "vee", w: "double you", x: "ex", y: "why", z: "zed",
  };

  // ------------------------------------------------------------ item lists

  const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  const LOWER = "abcdefghijklmnopqrstuvwxyz".split("");

  /**
   * One picture per letter, things young children know. It is the clue that runs across the
   * screen when a child is stuck, and the example word for that letter's sound.
   * (x uses fox, which ends in x: there is no common picture that starts with it.)
   */
  const PICTURES = {
    a: ["🍎", "apple"], b: ["⚽", "ball"], c: ["🐱", "cat"], d: ["🐶", "dog"], e: ["🥚", "egg"], f: ["🐟", "fish"],
    g: ["🐐", "goat"], h: ["🐎", "horse"], i: ["🍦", "ice cream"], j: ["🧃", "juice"], k: ["🪁", "kite"], l: ["🦁", "lion"],
    m: ["🐒", "monkey"], n: ["👃", "nose"], o: ["🍊", "orange"], p: ["🐷", "pig"], q: ["👸", "queen"], r: ["🐇", "rabbit"],
    s: ["☀️", "sun"], t: ["🐅", "tiger"], u: ["☂️", "umbrella"], v: ["🚐", "van"], w: ["🐳", "whale"], x: ["🦊", "fox"],
    y: ["🪀", "yo-yo"], z: ["🦓", "zebra"],
  };

  /**
   * The sound each consonant makes: [letter, what the game says]. The example word and picture
   * come from PICTURES. The game says "buh, as in ball" after a miss; the teacher's card shows
   * the same so they know what to listen for. Hard c and g are used (cat, goat).
   */
  const CONSONANTS = [
    ["b", "buh"], ["c", "kuh"], ["d", "duh"], ["f", "fuh"], ["g", "guh"], ["h", "huh"], ["j", "juh"],
    ["k", "kuh"], ["l", "luh"], ["m", "muh"], ["n", "nuh"], ["p", "puh"], ["q", "kwuh"], ["r", "ruh"],
    ["s", "suh"], ["t", "tuh"], ["v", "vuh"], ["w", "wuh"], ["x", "ksuh"], ["y", "yuh"], ["z", "zuh"],
  ].map(([l, say]) => [l, say, PICTURES[l][1], PICTURES[l][0]]);

  /**
   * Vowel sounds. A long vowel is shown with a macron (ā) and a short one with a breve (ă),
   * the way phonics books mark them. [shown, what the game says, example word, picture]
   */
  const VOWELS = [
    ["ā", "ay", "cake", "🎂"], ["ē", "ee", "tree", "🌳"], ["ī", "eye", "bike", "🚲"], ["ō", "oh", "boat", "⛵"], ["ū", "you", "cube", "🧊"], // long
    ["ă", "aa", "apple", "🍎"], ["ĕ", "eh", "egg", "🥚"], ["ĭ", "ih", "insect", "🐞"], ["ŏ", "ah", "octopus", "🐙"], ["ŭ", "uh", "umbrella", "☂️"], // short
  ];

  /** Consonant-vowel-consonant words with a short vowel, each with a picture. The child reads the word. */
  const CVC_WORDS = Object.entries({
    cat: "🐱", hat: "🎩", map: "🗺️", bag: "🎒", sad: "😢", can: "🥫", bat: "🦇", man: "👨",
    bed: "🛏️", pen: "🖊️", red: "🔴", net: "🥅", leg: "🦵", hen: "🐔", jet: "✈️", web: "🕸️",
    pig: "🐷", fin: "🦈", lip: "👄", bin: "🗑️", big: "🐘", kid: "🧒", six: "6️⃣", zip: "🤐",
    dog: "🐶", hot: "🔥", pot: "🍲", mop: "🧹", box: "📦", rod: "🎣", fox: "🦊", log: "🪵",
    sun: "☀️", cup: "☕", bus: "🚌", tub: "🛁", nut: "🥜", hut: "🛖", bug: "🐛", hug: "🤗",
  }).map(([word, clue]) => ({ display: word, spoken: word, clue }));

  /**
   * Which letters (or words) sound alike. A listening question never offers two choices from the same
   * group, so a child is never asked to tell B from D or P, M from N, and so on.
   */
  const NAME_GROUPS = { // letter NAMES: bee cee dee ee gee pee tee vee zed all end in "ee"; eff ell em en ess ex all start with "e"
    b: "ee", c: "ee", d: "ee", e: "ee", g: "ee", p: "ee", t: "ee", v: "ee", z: "ee",
    f: "eh", l: "eh", m: "eh", n: "eh", s: "eh", x: "eh",
    a: "ay", j: "ay", k: "ay", i: "eye", y: "eye", q: "oo", u: "oo", w: "oo", r: "r", o: "o", h: "h",
  };
  const SOUND_GROUPS = { // consonant SOUNDS that are easy to mix up
    b: "p", p: "p", d: "t", t: "t", g: "k", k: "k", c: "k", q: "k", f: "f", v: "f", s: "s", z: "s",
    m: "m", n: "m", l: "l", r: "l", w: "l", y: "l", h: "h", j: "j", x: "x",
  };
  const VOWEL_GROUPS = { "ā": "a1", "ē": "e1", "ī": "i1", "ō": "o1", "ū": "u1", "ă": "a2", "ĕ": "ei", "ĭ": "ei", "ŏ": "ou", "ŭ": "ou" };
  const WORD_GROUP = (it) => ({ a: "a", e: "ei", i: "ei", o: "ou", u: "ou" })[it.key[1]]; // words: by their short vowel
  const letterGroup = (table) => (it) => table[it.key.toLowerCase()];
  const mapGroup = (table) => (it) => table[it.key];

  // What a child SEES is the plain letter (a, e, i, o, u: no marks over them, which would only confuse). The long and
  // short a, e, i, o, u are told apart by their picture word (cake / apple). The key keeps the old mark, so saved progress still matches.
  const plain = (x) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const soundItem = ([shown, say, example, clue]) => {
    const nfd = shown.normalize("NFD"), kind = /\u0304/.test(nfd) ? "long" : /\u0306/.test(nfd) ? "short" : "";
    return {
      key: shown, display: plain(shown),
      spoken: say + ", " + example, // e.g. "nuh, nose": the word helps when a bare sound is said badly
      heard: say, slow: true, // played in a listening question as ONE long sound (the game speaks it slowly), no example word
      hint: (kind ? kind + " " + plain(shown) + ": " : "") + "says “" + say + "” as in " + example, // shown to the teacher
      clue, say, example, kind,
    };
  };

  /*
   * Level config. Items may be plain strings (a letter) or { display, spoken, hint } objects.
   * `kid` is the short friendly label the game shows to children.
   * `mode: "sound"` marks a stage where the child says the letter's SOUND, not its name: the game
   * then shows a sound cue and the picture word with the letter, and demonstrates at the start.
   * To add a level, add an entry here: the engine and the screens need no other change.
   */
  // How a difficulty asks "listen and tap" questions: what to tell the child, and which choices sound alike.
  // "ask" is what the game says out loud. For letter names it says the name spelled so speech reads it right ("ess", not "S").
  const LISTEN_NAME = { prompt: "Which letter is this?", ask: (it) => it.heard + ". Which letter is this?", group: letterGroup(NAME_GROUPS) };
  const LISTEN_SOUND = { prompt: "Which letter says this sound?", group: letterGroup(SOUND_GROUPS) };
  const LISTEN_VOWEL = { prompt: "Which vowel says this sound?", group: mapGroup(VOWEL_GROUPS) };
  const LISTEN_WORD = { prompt: "Tap the word you hear!", group: WORD_GROUP };

  const LEVELS = [
    {
      id: 1,
      name: "Level 1",
      difficulties: [
        { id: 1, name: "Letter names: upper case", kid: "Big letters", listen: LISTEN_NAME, items: UPPER },
        { id: 2, name: "Letter names: lower case", kid: "Small letters", listen: LISTEN_NAME, items: LOWER },
      ],
    },
    {
      id: 2,
      name: "Level 2",
      difficulties: [
        { id: 1, name: "Letter names: lower case", kid: "Small letters", listen: LISTEN_NAME, items: LOWER },
        { id: 2, name: "Consonant sounds", kid: "Letter sounds", mode: "sound", listen: LISTEN_SOUND, items: CONSONANTS.map(soundItem) },
      ],
    },
    {
      id: 3,
      name: "Level 3",
      difficulties: [
        { id: 1, name: "Consonant sounds", kid: "Letter sounds", mode: "sound", listen: LISTEN_SOUND, items: CONSONANTS.map(soundItem) },
        { id: 2, name: "Vowel sounds (long and short)", kid: "Vowel sounds", mode: "sound", listen: LISTEN_VOWEL, items: VOWELS.map(soundItem) },
      ],
    },
    {
      id: 4,
      name: "Level 4",
      difficulties: [
        { id: 1, name: "Vowel sounds (long and short)", kid: "Vowel sounds", mode: "sound", listen: LISTEN_VOWEL, items: VOWELS.map(soundItem) },
        { id: 2, name: "Short vowels in CVC words", kid: "Read the word", listen: LISTEN_WORD, items: CVC_WORDS },
      ],
    },
  ];

  /** Turn a config item (string or object) into { key, display, spoken, hint, clue }. */
  function normalizeItem(raw) {
    if (typeof raw === "string") {
      // A single letter is spoken by its name; a word is spoken as itself.
      const pic = PICTURES[raw.toLowerCase()];
      const say = LETTER_NAMES[raw.toLowerCase()] || raw;
      return { key: raw, display: raw, spoken: say, heard: say, hint: "", clue: pic ? pic[0] : "", example: pic ? pic[1] : "" };
    }
    return {
      key: raw.key || raw.display,
      display: raw.display,
      spoken: raw.spoken || raw.display,
      heard: raw.heard || raw.spoken || raw.display,
      slow: !!raw.slow,
      example: raw.example || "",
      kind: raw.kind || "",
      hint: raw.hint || "",
      clue: raw.clue || "",
      say: raw.say || "",
      example: raw.example || "",
    };
  }

  // ----------------------------------------------------------------- state

  const covKey = (levelId, diffId) => levelId + ":" + diffId;

  function findLevelIndex(levels, levelId) {
    const i = levels.findIndex((l) => l.id === levelId);
    return i >= 0 ? i : 0;
  }

  /**
   * Build a fresh game state from saved progress (or nothing, for a new child).
   * progress = { level, difficulty, covered: { "1:1": ["A", ...] }, completedLevels: [1] }
   * Streak and wrong-in-a-row always start fresh on a new session.
   */
  function createState(progress, levels) {
    levels = levels || LEVELS;
    progress = progress || {};
    const levelIndex = findLevelIndex(levels, progress.level);
    const level = levels[levelIndex];
    let diffIndex = level.difficulties.findIndex((d) => d.id === progress.difficulty);
    if (diffIndex < 0) diffIndex = 0;
    const covered = {};
    for (const [k, v] of Object.entries(progress.covered || {})) covered[k] = Array.from(v);
    return {
      levels,
      levelIndex,
      diffIndex,
      streak: 0,
      wrongInARow: 0, // also how close the chasing teacher is: 3 = caught
      covered, // { "levelId:diffId": [item keys answered correctly at least once] }
      completedLevels: Array.from(progress.completedLevels || []),
      missed: [], // [{ key, wait }]: missed items waiting to come back
      lastKey: null, // key of the item asked most recently
      lastTap: false, // was the last question a "tap the answer" one? (never two in a row)
      sinceTap: RULES.MAX_SAY_RUN, // "say it" questions since the last tap question; a new stage starts with a listening one
      current: null, // the item being asked right now
      status: "playing", // "playing" | "levelComplete"
    };
  }

  const currentLevel = (s) => s.levels[s.levelIndex];
  const currentDifficulty = (s) => currentLevel(s).difficulties[s.diffIndex];

  /** All items of the current difficulty, normalised. */
  function poolOf(s) {
    return currentDifficulty(s).items.map(normalizeItem);
  }

  function coveredKeys(s) {
    const k = covKey(currentLevel(s).id, currentDifficulty(s).id);
    return (s.covered[k] = s.covered[k] || []);
  }

  function markCovered(s, key) {
    const list = coveredKeys(s);
    if (!list.includes(key)) list.push(key);
  }

  /**
   * Reset the per-attempt counters (used on moving on and on repeating a stage).
   * lastKey is kept on purpose: after "Let's try again" the item just missed
   * must not be asked straight away either.
   */
  function resetAttempt(s) {
    s.sinceTap = RULES.MAX_SAY_RUN; s.lastTap = false;
    s.streak = 0;
    s.wrongInARow = 0;
    s.missed = [];
    s.current = null;
  }

  // ------------------------------------------------------ question engine

  function pick(arr, rng) {
    return arr[Math.floor(rng() * arr.length)];
  }

  /**
   * Choose the next item to ask and store it as state.current.
   *  1. A missed item whose countdown has reached 0 comes back first.
   *  2. Otherwise an uncovered item, in random order.
   *  3. If everything is covered, any item from the whole pool.
   * Never the same item twice in a row. Items waiting in the missed queue are
   * not drawn from the pool, so the 3 to 5 item gap is respected.
   */
  const shuffle = (a, rng) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /**
   * Three choices for a listening question: the right one and two that sound clearly different from it
   * AND from each other (each from a different sound group). Returns null if the pool is too small.
   */
  function listenChoices(s, item, rng, group) {
    const cfg = currentDifficulty(s).listen;
    if (!cfg) return null;
    group = group || cfg.group;
    const mine = group(item), byGroup = new Map();
    for (const it of poolOf(s)) {
      const g = group(it);
      if (it.key === item.key || g === mine || it.display === item.display) continue; // never two tiles that look the same
      if (!byGroup.has(g)) byGroup.set(g, []);
      byGroup.get(g).push(it);
    }
    const chosen = [item];
    for (const g of shuffle(Array.from(byGroup.keys()), rng)) {
      const options = byGroup.get(g).filter((it) => !chosen.some((c) => c.display === it.display));
      if (options.length) chosen.push(pick(options, rng));
      if (chosen.length === 3) break;
    }
    return chosen.length === 3 ? shuffle(chosen, rng) : null;
  }

  function nextQuestion(s, rng) {
    rng = rng || Math.random;
    const pool = poolOf(s);
    const byKey = new Map(pool.map((it) => [it.key, it]));

    let chosen = null;

    // 1. a missed item that is due
    const due = s.missed.findIndex((m) => m.wait <= 0 && m.key !== s.lastKey);
    if (due >= 0) {
      chosen = byKey.get(s.missed[due].key);
      s.missed.splice(due, 1);
    }

    // 2 and 3. draw from the pool
    if (!chosen) {
      const waiting = new Set(s.missed.map((m) => m.key));
      const done = new Set(coveredKeys(s));
      const notRecent = (it) => it.key !== s.lastKey;
      const notWaiting = (it) => !waiting.has(it.key);

      const tiers = [
        pool.filter((it) => notRecent(it) && notWaiting(it) && !done.has(it.key)), // uncovered
        pool.filter((it) => notRecent(it) && notWaiting(it)), // whole pool
        pool.filter(notRecent), // tiny pools only: ignore the missed queue
        pool, // pool of one: nothing else to choose
      ];
      const candidates = tiers.find((t) => t.length > 0);
      chosen = pick(candidates, rng);
      // A drawn item that was also queued (tiny pools only) leaves the queue.
      s.missed = s.missed.filter((m) => m.key !== chosen.key);
    }

    // Every other waiting item is now one question closer to returning.
    for (const m of s.missed) if (m.wait > 0) m.wait -= 1;

    // Mix and match. Mostly "say it" (kind "say"); sometimes "listen and tap the right one" (kind "listen").
    // Never two tap questions in a row.
    const cfg = currentDifficulty(s).listen;
    chosen.kind = "say";
    if (cfg && !s.lastTap && (s.sinceTap >= RULES.MAX_SAY_RUN || rng() < RULES.LISTEN_CHANCE)) {
      const choices = listenChoices(s, chosen, rng);
      if (choices) { chosen.kind = "listen"; chosen.choices = choices; chosen.prompt = cfg.prompt; chosen.ask = cfg.ask ? cfg.ask(chosen) : chosen.heard; }
    }
    chosen.listen = chosen.kind !== "say"; // the child taps an answer (so no teacher is needed)
    s.lastTap = chosen.listen;
    s.sinceTap = chosen.listen ? 0 : s.sinceTap + 1;

    s.current = chosen;
    s.lastKey = chosen.key;
    return chosen;
  }

  // ----------------------------------------------------------------- rules

  /**
   * Apply the teacher's verdict for state.current. Mutates state and returns
   * { events } for the renderer, in the order they should be played:
   *
   *   { type: "correct",   item, streak }
   *   { type: "incorrect", item, wrongInARow }              // 1 or 2: the teacher gets closer
   *   { type: "difficultyComplete", fromDifficulty, toDifficulty }
   *   { type: "levelComplete", level, nextLevel }           // nextLevel is null after the last level
   *   { type: "repeatStage", reason: "caught", fromDifficulty, toDifficulty }  // 3 wrong in a row
   *
   * After "difficultyComplete" and "repeatStage" the counters are already reset
   * and the next call to nextQuestion() belongs to the new stage.
   */
  function applyVerdict(s, verdict, rng) {
    rng = rng || Math.random;
    if (s.status !== "playing") throw new Error("Game is not in play");
    if (!s.current) throw new Error("No question is being asked");
    if (verdict !== "correct" && verdict !== "incorrect") throw new Error("Bad verdict: " + verdict);

    const item = s.current;
    const events = [];
    const level = currentLevel(s);
    const fromDifficulty = currentDifficulty(s).id;

    if (verdict === "correct") {
      s.streak += 1;
      s.wrongInARow = 0;
      markCovered(s, item.key);
      events.push({ type: "correct", item, streak: s.streak });

      if (s.streak >= RULES.STREAK_GOAL) {
        if (s.diffIndex + 1 < level.difficulties.length) {
          s.diffIndex += 1;
          resetAttempt(s);
          events.push({
            type: "difficultyComplete",
            fromDifficulty,
            toDifficulty: currentDifficulty(s).id,
          });
        } else {
          // Last difficulty done: the level is complete. The saved position moves to
          // Difficulty 1 of the next level (after the last level it stays on that level).
          if (!s.completedLevels.includes(level.id)) s.completedLevels.push(level.id);
          s.status = "levelComplete";
          const next = s.levels[s.levelIndex + 1] || null;
          if (next) s.levelIndex += 1;
          s.diffIndex = 0;
          resetAttempt(s);
          events.push({ type: "levelComplete", level: level.id, nextLevel: next ? next.id : null });
        }
      }
    } else {
      s.streak = 0;
      s.wrongInARow += 1;
      // The missed item returns after 3 to 5 other items.
      const gap =
        RULES.MISS_GAP_MIN + Math.floor(rng() * (RULES.MISS_GAP_MAX - RULES.MISS_GAP_MIN + 1));
      s.missed = s.missed.filter((m) => m.key !== item.key);
      s.missed.push({ key: item.key, wait: gap });
      events.push({ type: "incorrect", item, wrongInARow: s.wrongInARow });

      if (s.wrongInARow >= RULES.MAX_WRONG_IN_A_ROW) {
        // Caught. Failing D1 repeats D1. Failing any later difficulty goes back to D1.
        s.diffIndex = 0;
        resetAttempt(s);
        events.push({
          type: "repeatStage",
          reason: "caught",
          fromDifficulty,
          toDifficulty: currentDifficulty(s).id,
        });
      }
    }

    s.current = null;
    return { events };
  }

  // -------------------------------------------------------------- progress

  /** What is saved on the server after each verdict and on moving on. */
  function toProgress(s) {
    return {
      level: currentLevel(s).id,
      difficulty: currentDifficulty(s).id,
      covered: JSON.parse(JSON.stringify(s.covered)),
      completedLevels: Array.from(s.completedLevels),
    };
  }

  /**
   * The part of the state that is not in the saved progress. It is sent to the
   * server with each checkpoint so that, if the phone reloads while the child
   * is waiting at a book, the same question comes back with the same streak and chase distance.
   * Take it right after nextQuestion().
   */
  function snapshotAttempt(s) {
    return {
      streak: s.streak,
      wrongInARow: s.wrongInARow,
      missed: s.missed.map((m) => ({ key: m.key, wait: m.wait })),
      lastKey: s.lastKey,
    };
  }

  /** Put a snapshot back and make `itemKey` the current question. Returns the item, or null if it is not in this pool. */
  function resumeAt(s, attempt, itemKey) {
    const item = poolOf(s).find((it) => it.key === itemKey);
    if (!item) return null;
    if (attempt) {
      s.streak = attempt.streak;
      s.wrongInARow = attempt.wrongInARow;
      s.missed = (attempt.missed || []).map((m) => ({ key: m.key, wait: m.wait }));
      s.lastKey = attempt.lastKey || item.key;
    } else {
      s.lastKey = item.key;
    }
    s.current = item;
    return item;
  }

  return {
    RULES,
    LEVELS,
    LETTER_NAMES,
    createState,
    nextQuestion,
    applyVerdict,
    snapshotAttempt,
    resumeAt,
    listenChoices,
    toProgress,
    normalizeItem,
    currentLevel,
    currentDifficulty,
    poolOf,
  };
});
