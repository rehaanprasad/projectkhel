# Project Khel (prototype)

A dino-game style runner that teaches the English alphabet and early phonics. A boy runs through a
scene and stops at a **book**. The book shows a letter (or a word). The child says it out loud, a
teacher listens and taps a tick or cross on their own phone, and the game reacts. The game never
listens to the child.

## The four levels

Each level has two difficulties and its own scene. A child needs 5 correct in a row to finish a
difficulty, and finishing Difficulty 2 completes the level and unlocks the next one.

| Level | Scene | Difficulty 1 | Difficulty 2 |
|---|---|---|---|
| 1 | Sunny village | Letter names, upper case (A, B, C...) | Letter names, lower case (a, b, c...) |
| 2 | Beach | Letter names, lower case | **Consonant sounds** (b says "buh" as in ball) |
| 3 | Jungle | Consonant sounds | **Vowel sounds**, long and short |
| 4 | Night sky | Vowel sounds, long and short | **Short vowels in CVC words** (the child reads "cat", "pig", "sun"...) |

In the sound levels the book shows the letter and the child says its **sound**, not its name. So that children don't just say the letter's name again, every sound stage starts with a spoken
example ("Now say the sound the letter makes! Like buh, for ball"), those books carry a speaker sign, and
the question page says "Say the sound!" with a talking head, moving sound waves and the picture word
(b ⚽ ball). Vowels are shown as plain letters (no marks over them, which would only confuse young
children); the long and short sounds are told apart by their picture word (a 🎂 cake or a 🍎 apple). The
teacher's card spells out what to listen for, for example *long a: says "ay" as in cake*.

## How the run works

- **The teacher is chasing the boy.** There are no lives. Each wrong answer makes the boy stumble and
  the teacher get one step closer. **3 wrong in a row and she catches him** (a friendly game of tag:
  "Caught you! Let's try again") and the stage repeats. A right answer lets him get away again.
- **Boy or girl:** the child picks a boy or a girl runner when making their account.
- **Obstacles:** two small ones before every book, picked from three per scene (village: rock, hay
  bale, crate; beach: sandcastle, crab, beach ball; jungle: log, turtle, stump; night: crystal, glowing
  mushroom, snail). **Tap anywhere** on a phone, or press **Space / ↑** on a laptop, to jump. Hitting one only makes
  the boy stumble for a moment; it never counts against the child. "Tap to jump!" shows until the
  child has jumped two obstacles.
- **Room to jump:** the jump is high (about three obstacles tall) and long, the two obstacles are about
  2.5 seconds apart, and a tap slightly too early (while still in the air) still counts.
- **A mix of question types.** Most questions are "say it": the instruction is written on screen ("Say this
  letter!", "Say the sound!", "Say this word!" are written above the question, not spoken) and the teacher ticks or crosses. The first question of
  every stage is **listen and tap**, then roughly every second or third one, and never more than two
  "say it" in a row (two tap questions never come one after the other). In a tap question the game
  speaks and the child taps the right one of three:
  - **Letter names:** it says the name spelled so speech reads it right, then asks, for example
    "ess. Which letter is this?" (the speaker button says it again).
  - **Sounds:** it says the sound once, slowly and stretched, and asks "Which letter says this sound?".
  - **Words:** "Tap the word you hear!"
  The three choices always sound clearly different (so never B with D or P, M with N, F with S...; the
  groups are `NAME_GROUPS`, `SOUND_GROUPS` and `VOWEL_GROUPS` in `engine.js`) and never look the same.
  The child's own tap is the answer, so these need no teacher (the teacher page shows the child as "not
  at a book" meanwhile). A wrong tap is the same as a cross: the boy stumbles and the teacher gets closer.
- **Coins:** about 14 a run, never everywhere: an arc of four over each obstacle (jumping gets them) and a
  short row of three on the ground after each. They spin, glint and bob, ding when collected (a little
  higher in a row) and burst into stars. The total shows top left, is saved with the child's progress,
  and shows next to their name on the menu.
- **Faster as it gets harder:** each difficulty runs 6% faster than the one before (Level 4 Difficulty 2
  is about 40% faster than the start). It is still 7 seconds from one book to the next.
- **Letters are written, not just shown:** at the book the letter (or word) draws itself stroke by stroke
  in handwriting order (top to bottom, round letters anticlockwise, a/d/g/q as "c then the stick").
- **Clues when stuck:** after 15 seconds at a book, a picture runs across the bottom of the screen
  (🍎 rolls by for a, 🐎 for h, 🐱 for cat...) and again every 15 seconds. Every letter, sound and word
  has one; the sound levels use the same picture as their example word ("buh, as in ball" ⚽).

## Run it

You need Node 20 or newer.

```bash
npm install
npm start
```

The server prints two addresses:

- `http://localhost:3000` for this computer
- `http://<laptop-ip>:3000` for phones on the same Wi-Fi (this is the one children and the teacher open)

Settings (all optional environment variables):

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `ADMIN_PASSWORD` | `teacher` | The one shared teacher password. **Change it** for real use |
| `DB_PATH` | `./khel.db` | Where the SQLite file lives |

Example: `ADMIN_PASSWORD=mysecret PORT=8080 npm start` (on Windows PowerShell:
`$env:ADMIN_PASSWORD="mysecret"; npm start`).

**npm 12 note:** npm 12 blocks install scripts by default. `better-sqlite3` needs one to fetch its
native part, so `package.json` already lists it under `allowScripts`. If `npm install` ever warns
that a script was blocked, run `npm install-scripts approve better-sqlite3` and then
`npm rebuild better-sqlite3`.

## How to play (two phones)

1. **Child's phone:** open the address, tap **Create user**, pick a boy or a girl, a name and a 4 number
   PIN. The name is unique, so it is all the teacher needs (it is shown in the top right while playing).
2. **Teacher's phone:** open the same address, tap **Admin**, enter the teacher password, type the
   child's **name** (capitals don't matter) and tap **Add**. The note box under each name is optional
   and stays on the teacher's phone only.
3. Child taps **Play**. The boy runs for about 7 seconds, reaches a book and the screen shows only
   the question with looping dots. The child says the answer.
4. The teacher's card shows a pulsing green dot and "Asking: B" (and, in the sound levels, what to
   listen for). Tap the **tick** or the **cross**. Only that child moves on.

## Tests

```bash
npm test
```

- `test/engine.test.js`: the rules and question engine (5 in a row advances, 3 wrong in a row is a
  catch and repeats, other mistakes never repeat, counters reset, D2 failure goes back to D1, uncovered
  letters first, a missed letter returns after 3 to 5 others, never the same letter twice in a row),
  the four levels' item lists (21 consonants, 10 vowels, the CVC words), every item has a picture clue,
  and moving from one level to the next.
- `test/server.test.js`: accounts, login lockout, progress, and the checkpoint / verdict flow.

## Files

| File | What it is |
|---|---|
| `server.js` | Express + SQLite server and the JSON API |
| `public/index.html` | The front end: screens, game flow, sound, teacher page (CSS and JS inline) |
| `public/engine.js` | Pure game rules, question engine and the **levels** (`LEVELS`). No drawing, sound or network. Also used by the tests |
| `public/art.js` | **All the artwork**: the four scenes, the boy, the teacher, the obstacles and the book. Placeholder art, easy to replace |
| `public/glyphs.js` | Letters, marked vowels and words drawn as thick strokes |
| `test/` | Unit and API tests |

No libraries, no fonts and no internet are needed by the front end.

Things you can tune at the top of `public/index.html`: `SECONDS_PER_BOOK` (7), `SCROLL_SPEED`,
`SPEED_STEP` (6% faster per difficulty), `CHASE` (where the teacher runs after 0 to 3 misses) and
`CLUE_AFTER` (15 s). The pictures for each letter are `PICTURES` in `engine.js`. The
rules numbers (streak of 5, 3 wrong in a row, 3 to 5 item gap) are in `RULES` at the top of
`public/engine.js`. To add a level, add an entry to `LEVELS` in `engine.js` (and, if you want a new
scene, one entry to `THEMES` in `art.js`).

## Assumptions and choices (not fully specified in the brief)

- **Scenery:** each level has its own scene (village, beach, jungle, night sky), replacing the original
  campus. The menu shows the scene of the level the child is on. Levels above 4 reuse the last scene.
- **Consonant sounds** cover all 21 consonants (b c d f g h j k l m n p q r s t v w x y z), using the
  hard sounds for c and g (cat, goat). After a miss the game says the sound twice and then the word, for example "buh, buh, ball".
  Text-to-speech cannot always say a bare sound well, which is why the example word is added. The
  example words are the clue pictures, chosen so a young child can name them (h horse, j juice,
  n nose, x fox: no common picture starts with x, so a word that ends with it is used).
- **Voice:** the game uses the phone's own text-to-speech, preferring an Indian-English voice
  (en-IN), then British, then any English, and speaks slowly. Letter Z is "zed", as Indian schools say it.
  How clear a bare sound like "nuh" is depends on the phone's voice, which is why every sound is said
  twice and followed by a word that starts with it. Recorded audio would be clearer still.
- **Clue pictures** are the phone's built-in emoji, so they look a little different on iPhone, Android
  and Windows, and very old phones may not show the newest ones (🪀 yo-yo, 🛖 hut, 🪵 log).
- **Vowel sounds** are the five long and five short vowels, shown as plain letters. After a miss the game
  says, for example, "ay, cake" (long a) or "aa, apple" (short a). Internally they keep their old keys,
  so saved progress still matches.
- **CVC words:** the child reads the whole word (a list of 40 short-vowel words, 8 for each vowel).
  The book for a word is wider than the book for a letter.
- **Progress through levels:** finishing Level N saves the child's place as Level N+1, Difficulty 1, so
  **Play** continues there. After Level 4 the place stays at Level 4, Difficulty 1. Failing Difficulty 2
  of any level goes back to Difficulty 1 of that same level. "Covered" letters are kept separately for
  each level and difficulty.
- The teacher page is protected by one shared password because the brief did not specify admin login.
  Wrong passwords are rate limited per IP.
- Teacher labels and the list of added children stay in the teacher's browser only. They are never sent
  to the server.
- "Covered" means an item was answered correctly at least once in that difficulty (saved on the account).
- PINs are 4 digits and stored hashed with `crypto.scrypt` and a per-user salt. Names are unique ignoring
  case, and children are known by their name everywhere. (The database still keeps an internal 4
  character code per account, which nobody sees; old accounts keep working and default to the boy.)
- Teacher lists saved before names replaced IDs are not carried over: add the children again by name.
- **Run timing:** within a run the speed is constant, so the book starts speed x `SECONDS_PER_BOOK`
  pixels away, off the right edge. From the end of one question to the checkpoint of the next is
  exactly 7 seconds of running, at every speed. The top speed is capped so an obstacle is still on
  screen for about 1.5 seconds before it reaches the boy.
- **Mistakes and the chase:** the earlier "5 lives" rule is gone. The only way to be sent back is 3 wrong
  in a row (caught). Obstacles never send a child back; they only cause a stumble.
- **Letters are drawn as thick strokes** (`glyphs.js`), not with a font, so lower case `a` and `g` are
  single-storey on every phone, with no font download. Wide letters like `W` and words are scaled to
  fit the screen width, so they can be a little under 40% of the screen height on narrow phones.
- The front end is `index.html` plus three extra scripts (`engine.js`, `glyphs.js`, `art.js`): the rules
  have to be a separate module that Node can test, and the art is separate so it can be swapped.
- **Laptops and tablets:** on a screen wider than a phone the game shows as a centred phone-shaped column.
- A small **home button** (bottom left, only while running) lets a child leave to the menu. It is hidden
  on the checkpoint screen, which shows only the question, the HUD and the mute button.
- **Missed-item queue and repeats:** when a stage is repeated (or a difficulty is completed) the queue
  of missed items is cleared. The item just asked is still never asked again straight away.
- **Resuming:** progress (level, difficulty, covered items) is saved after every verdict. The streak and
  the chase (wrong-in-a-row) restart fresh when a child starts a new session, **except** when the page is
  closed while the child is waiting at a book: then the same book, streak and chase distance come back.
- **No lost verdicts:** a verdict stays on the server until the child's device confirms it, so a dropped
  Wi-Fi response cannot lose it. If the server restarts while a child waits, the child's device
  re-registers its checkpoint on its own.
- Sounds are all synthesised with the Web Audio API. Speech for the correct answer uses the browser's
  `speechSynthesis`; if the phone has no speech voice it is skipped silently.
- **Background music** is a short bouncy loop, also synthesised (`MELODY` and `BASS` in `index.html`). It
  starts after the first tap (phones require that), turns almost silent while a child is at a book so the
  teacher can hear them, stops on the teacher page and when the phone is locked, and the mute button
  silences it.
