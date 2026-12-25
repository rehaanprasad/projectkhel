# Project Khel (prototype)

A fast, blocky, Crossy-Road-style runner that teaches the English alphabet and early phonics. A child
hops along the road from **Asawarpur** to **Ashoka**. The game says a letter, three letters pop up, and the
right one moves the runner forward: into the traffic, then out of it again. So it takes the right answer
**and** the right moment. At Ashoka a **teacher starts chasing them**.

The teacher can record their own voice for everything the child hears.

**Play it:** https://project-khel.onrender.com (the first open can take a minute while the server wakes up).

## How it plays

- **Every level has two stages:** the road from Asawarpur to the Ashoka gate, then the campus with the
  teacher behind you.
- **Right answer:** one stop forward (from the kerb into the lane, on to the next lane, or off the road and
  on to the next kerb), a coin, a little more speed, one step along the journey bar. **10 steps** finish a stage.
- **Traffic:** hop into a lane as something drives past and it hits you, so wait for a gap. Every lane is a mix, with uneven gaps and
  changing speeds. Once a child is
  standing in a lane the next vehicle slows down and takes about 8 seconds to arrive (6 in the last stage),
  so there is time to listen and think. It stops while an answer is being shown.
- **Being hit** costs one of 3 lives and the runner stumbles back to the kerb. Hit on the last life: the level
  starts again from Asawarpur (at Ashoka, the teacher catches them). Every stage starts with 3 lives.
- **Wrong answer:** costs no life and no steps. The right one turns green, the tapped one red, the letter is said again,
  and after about 2 seconds the next question comes. The missed letter comes back after 3 to 5 others.
- **Roads get wider:** one lane in level 1, up to two in level 2, up to three in levels 3 and 4.
- **On the way to Ashoka** there are cows, buffaloes, goats, bullock carts, vegetable carts, cycles, cars, autos,
  tractors and trucks. Inside Ashoka, only cycles and cars.
- **Time:** the screen creeps forward while the child thinks. After 12 seconds on the kerb the answer is shown.
- **On campus** the teacher gets closer with every life lost.
- The three choices never sound alike (no B with D, no M with N) and never look the same.

| Level | Road to Ashoka | Ashoka, with the teacher chasing |
|---|---|---|
| 1 | Letter names, upper case | Letter names, lower case |
| 2 | Letter names, lower case | Consonant sounds |
| 3 | Consonant sounds | Vowel sounds, long and short |
| 4 | Vowel sounds, long and short | Short-vowel words (cat, pig, sun...) |

## Recording the voice

Menu, **Admin**, teacher password. For each letter, sound or word: **Record**, say it, **Stop** (it plays
back), **Save**. From then on every child hears that recording. Silence at both ends is cut off
automatically. Anything not recorded uses the default clip in `public/voices/`.

The microphone only works on an `https://` address or on the computer running the server
(`http://localhost:3000`). Browsers block it on `http://192.168...` addresses.

Recordings are stored in the database file, so they last as long as that file does. See Hosting:
the live site loses them often.

## Run it

You need Node 20 or newer.

```bash
npm install
npm start
```

The server prints an address for this computer and one for phones on the same Wi-Fi.

| Variable | Default | What it does |
|---|---|---|
| `PORT` | `3000` | Port to listen on |
| `ADMIN_PASSWORD` | `teacher` | The one shared teacher password. **Change it** for real use |
| `DB_PATH` | `./khel.db` | The SQLite file: accounts, progress and voice recordings |

**npm 12 note:** if `npm install` warns that a script was blocked, run
`npm install-scripts approve better-sqlite3` and then `npm rebuild better-sqlite3`.

## Hosting

Render runs the live site from `render.yaml` and redeploys on **every push to `main`**, so work on a branch and
merge when it is ready. On the free plan the disk is wiped on every redeploy, restart and sleep: accounts,
progress and voice recordings on the live site are lost each time (the default voices are not). To keep them,
add a paid Render disk mounted at `/data` and set `DB_PATH=/data/khel.db`. The teacher password there is the
`ADMIN_PASSWORD` setting in the Render dashboard.

## Files

| File | What it is |
|---|---|
| `server.js` | Express + SQLite server and the JSON API |
| `public/index.html` | Screens, game flow, sound, the Voices page (CSS and JS inline) |
| `public/engine.js` | Pure rules, question engine, the `LEVELS`, and the list of things to record (`VOICES`) |
| `public/world.js` | **All the artwork**: the 3D world, people, vehicles, buildings (three.js) |
| `public/glyphs.js` | Letters as strokes, turned into pixels |
| `public/clip.mjs` | Trims a recording and makes it a WAV |
| `public/voices/` | Default clips (an Indian English computer voice), one per letter, sound and word |
| `tools/default-voices.mjs` | Makes those clips again (Windows and ffmpeg). Run it after adding letters or words |
| `test/` | `npm test` |

three.js is served from `node_modules` at `/vendor`, so phones need no internet beyond this server.

Tuning: speeds, the 12 and 8 seconds, how long a wrong answer stays, how far the screen creeps and the teacher's
distances are at the top of the script in `public/index.html`; the 10 steps and 3 lives are `RULES` in
`public/engine.js`, next to the lanes of each road (`roads` in `LEVELS`); what drives where is `TRAFFIC` in
`public/world.js`.

## Good to know

- Children log in with a unique name and a 4 number PIN (hashed; 5 wrong tries lock the name for 60 seconds).
- Level, stage, coins and letters covered are saved after every answer. Leaving mid-stage restarts that stage.
- The music button turns off music and effects but not the voice, because the voice is the question.
- Letter Z is "zed".
- The game fills the screen on phones (upright or sideways), tablets and laptops. Wider screens see more of the road.
