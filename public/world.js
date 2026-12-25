/*
 * Project Khel: the 3D world (all artwork lives here).
 *
 * A Crossy-Road-style world of boxes, drawn small and scaled up so the pixels show. The runner hops
 * along rows of ground ("n" = row number = distance from the start). It stops at the kerb before each road
 * and on every lane, and only moves when the game calls leap(). Traffic in its lane can hit it: see onHit
 * and patience. Two places so far, both PLACEHOLDERS: the road from Asawarpur, and the Ashoka campus behind the gate.
 *
 * To change the look: MODELS (everything standing on the ground), PEOPLE, and the two functions
 * roadRow / campusRow that decide what goes on each row. No game rules in here.
 */
import * as THREE from "./vendor/three.module.min.js";

const PIXEL = 8.6 / 230;   // the size of one drawn pixel, in rows; the picture is then scaled up
const AHEAD = 19, BEHIND = 15; // rows kept in front of and behind the runner
const GAP_MIN = .9;        // the teacher never overlaps the runner
const NO_TEACHER = 13;     // a gap this big is off the screen
const CAMERA = new THREE.Vector3(3.2, 13, 10);

/* ------------------------------------------------------------------ boxes */
const material = new THREE.MeshLambertMaterial({ vertexColors: true });

/** Join boxes into one shape. Each box: [x, y, z, width, height, depth, colour]; x and z are its middle, y its bottom. */
function shape(boxes) {
  const pos = [], nor = [], col = [], c = new THREE.Color();
  for (const [x, y, z, w, h, d, colour] of boxes) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z).toNonIndexed();
    pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array);
    c.set(colour);
    for (let i = 0; i < g.attributes.position.count; i++) col.push(c.r, c.g, c.b);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  return out;
}
function mesh(geometry, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  return m;
}
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const between = (a, b) => a + Math.random() * (b - a);

/* ----------------------------------------------------------------- MODELS */
const tree = (h, leaf, light) => shape([
  [0, 0, 0, .3, .7, .3, "#7A4B2A"], [0, .6, 0, 1.15, h * .55, 1.15, leaf], [0, .6 + h * .55, 0, .8, h * .3, .8, light],
]);
const house = (wall, roof, door) => shape([
  [0, 0, 0, 2.5, 1.5, 2.2, wall], [0, 1.5, 0, 2.7, .18, 2.4, roof], [0, 1.68, 1.05, 2.6, .22, .12, wall], [0, 1.68, -1.05, 2.6, .22, .12, wall],
  [-1.24, 1.68, 0, .12, .22, 2.1, wall], [1.24, 1.68, 0, .12, .22, 2.1, wall], [.75, 1.68, -.5, .55, .6, .55, "#222831"], // black water tank on the roof
  [-.55, 0, 1.1, .55, 1, .08, door], [.6, .6, 1.1, .6, .5, .08, "#7FC4DE"],
]);
const wheels = (xs, z, r) => xs.flatMap((x) => [[x, 0, z, r, r, .12, "#1D1D26"], [x, 0, -z, r, r, .12, "#1D1D26"]]);
// Vehicles and animals face +x.
/** Somebody on a bicycle, facing +x. */
const cyclist = (shirt, trousers, frame, extra = []) => shape([
  ...[-.46, .46].map((x) => [x, 0, 0, .44, .44, .07, "#1D1D26"]), ...[-.46, .46].map((x) => [x, .14, 0, .16, .16, .09, "#C9CDD6"]),
  [0, .34, 0, .8, .08, .08, frame], [-.22, .4, 0, .08, .24, .08, frame], [.42, .4, 0, .08, .42, .08, frame], [.42, .8, 0, .08, .06, .5, "#30343B"], [-.22, .62, 0, .3, .07, .2, "#30343B"],
  [-.02, .3, .13, .14, .4, .12, trousers], [-.02, .42, -.13, .14, .28, .12, trousers], [-.14, .68, 0, .34, .46, .36, shirt], [.14, .94, .2, .42, .1, .1, shirt], [.14, .94, -.2, .42, .1, .1, shirt],
  [-.08, 1.14, 0, .4, .36, .4, "#B97A4E"], [-.1, 1.46, 0, .46, .13, .46, "#2A1D18"], [.13, 1.3, .1, .04, .09, .07, "#2B2A3C"], [.13, 1.3, -.1, .04, .09, .07, "#2B2A3C"], ...extra,
]);
const legs = (xs, z, h, colour) => xs.flatMap((x) => [[x, 0, z, .13, h, .13, colour], [x, 0, -z, .13, h, .13, colour]]);
const car = (c) => shape([[0, .15, 0, 1.7, .42, .82, c], [-.1, .57, 0, .95, .36, .7, "#BFE6F5"], [-.1, .93, 0, .95, .08, .74, c], [.84, .3, 0, .06, .14, .7, "#FFF3B0"], ...wheels([-.5, .5], .4, .34)]);

const MODELS = {
  trees: [tree(2, "#3F9142", "#58B14F"), tree(1.5, "#4DA34A", "#6CC25B"), tree(2.7, "#2F7D3B", "#479A48")],
  houses: [
    house("#F4C95D", "#C8553D", "#3E7CB1"), house("#8FD3C1", "#C97B4A", "#7A4B2A"), house("#F2A7A0", "#A8503A", "#2E6F57"),
    shape([[0, 0, 0, 2.1, 1.1, 1.9, "#C08A5B"], [0, 1.1, 0, 2.6, .35, 2.4, "#D9B55B"], [0, 1.45, 0, 1.9, .35, 1.7, "#CDA548"], [0, 1.8, 0, 1.1, .3, .9, "#C1983D"], [0, 0, .95, .6, .8, .08, "#5A3A22"]]), // thatched hut
  ],
  cow: shape([
    [0, .35, 0, 1, .5, .5, "#FBF7EF"], [-.2, .45, 0, .3, .42, .53, "#6B4A36"], [.62, .6, 0, .36, .36, .34, "#FBF7EF"], [.8, .58, 0, .1, .2, .3, "#F0B7A8"],
    [.58, .96, .14, .08, .16, .08, "#4A3A30"], [.58, .96, -.14, .08, .16, .08, "#4A3A30"],
    ...[[-.36, .15], [-.36, -.15], [.36, .15], [.36, -.15]].map(([x, z]) => [x, 0, z, .14, .36, .14, "#E8E0D2"]),
  ]),
  buffalo: shape([
    [-.05, .36, 0, 1.15, .56, .56, "#3B3A42"], [.68, .58, 0, .36, .36, .36, "#3B3A42"], [.86, .56, 0, .1, .18, .28, "#6A6670"],
    [.6, .92, .22, .1, .08, .3, "#D8CFC0"], [.6, .92, -.22, .1, .08, .3, "#D8CFC0"], ...legs([-.45, .38], .17, .38, "#2B2A31"),
  ]),
  goat: shape([
    [0, .3, 0, .62, .32, .3, "#C98F5A"], [.4, .5, 0, .26, .28, .22, "#F3EBDD"], [.36, .78, .07, .07, .16, .06, "#4A3A30"], [.36, .78, -.07, .07, .16, .06, "#4A3A30"],
    [-.34, .5, 0, .1, .16, .08, "#F3EBDD"], ...legs([-.22, .22], .09, .32, "#8F6139"),
  ]),
  bullockCart: shape([
    [-.75, .42, 0, 1.3, .12, .86, "#A8693E"], [-.75, .54, .4, 1.3, .24, .07, "#8A5230"], [-.75, .54, -.4, 1.3, .24, .07, "#8A5230"], [-.85, .54, 0, .95, .4, .68, "#E3BC4B"],
    ...wheels([-.75], .5, .72), [.4, .5, 0, 1.2, .07, .07, "#8A5230"],
    [-.2, .54, 0, .3, .5, .36, "#F7F7F2"], [-.2, 1.04, 0, .3, .28, .3, "#B97A4E"], [-.2, 1.3, 0, .4, .16, .4, "#E5484D"], // the driver and his turban
    [.8, .36, 0, .85, .46, .46, "#F4EEE2"], [1.32, .6, 0, .3, .32, .3, "#F4EEE2"], [1.26, .9, .13, .07, .26, .07, "#4A3A30"], [1.26, .9, -.13, .07, .26, .07, "#4A3A30"], ...legs([.5, 1.1], .14, .38, "#DDD3C2"),
  ]),
  thela: shape([ // a vegetable cart, pushed along
    [.25, .44, 0, 1.2, .1, .8, "#3E7CB1"], ...wheels([-.1, .6], .42, .42), [0, .54, .18, .4, .2, .34, "#E5484D"], [.5, .54, .18, .4, .2, .34, "#58B14F"], [0, .54, -.2, .4, .2, .34, "#F08A24"], [.5, .54, -.2, .4, .2, .34, "#FFD42E"],
    [-.72, .34, 0, .3, .5, .36, "#8E5CF7"], [-.72, 0, .1, .15, .36, .13, "#2D3F73"], [-.6, 0, -.1, .15, .36, .13, "#2D3F73"], [-.5, .62, .2, .4, .1, .1, "#B97A4E"], [-.5, .62, -.2, .4, .1, .1, "#B97A4E"],
    [-.72, .84, 0, .36, .34, .36, "#B97A4E"], [-.72, 1.16, 0, .42, .12, .42, "#2A1D18"],
  ]),
  cycles: [
    cyclist("#FFB52E", "#2D3F73", "#E5484D"), cyclist("#F7F7F2", "#6B4A36", "#1FA05A", [[-.6, .5, 0, .4, .34, .5, "#D9B55B"]]), // one with a basket on the back
    cyclist("#FF6FA0", "#2E9E8F", "#3B82F6", [[-.42, .72, 0, .2, .4, .34, "#7B5BF2"]]), // one with a school bag
  ],
  hay: shape([[0, 0, 0, 1.1, .5, 1, "#E3BC4B"], [0, .5, 0, .8, .4, .7, "#D6AB38"], [0, .9, 0, .4, .3, .35, "#C99C2B"]]),
  pump: shape([[0, 0, 0, .7, .1, .7, "#B9B2A6"], [0, .1, 0, .16, .8, .16, "#2F8F6B"], [.2, .65, 0, .3, .1, .1, "#2F8F6B"], [-.25, .85, 0, .5, .07, .07, "#256E54"]]),
  mustard: shape([-3, -2, -1, 0, 1, 2, 3].flatMap((i) => [[i * .55, 0, 0, .3, .42, .4, "#5DA03C"], [i * .55, .42, 0, .36, .18, .46, "#FFD42E"]])),
  wheat: shape([-3, -2, -1, 0, 1, 2, 3].flatMap((i) => [[i * .55, 0, 0, .26, .6, .3, "#D9B23F"], [i * .55, .6, 0, .34, .2, .4, "#EBCB62"]])),
  vehicles: [
    car("#E5484D"), car("#F7F7F2"), car("#3B82F6"),
    shape([[0, .15, 0, 1.25, .4, .78, "#1FA05A"], [-.1, .55, 0, .95, .42, .72, "#22303A"], [-.1, .97, 0, 1.1, .16, .8, "#FFCB2E"], [.62, .3, 0, .06, .16, .2, "#FFF3B0"], ...wheels([-.4, .45], .38, .3)]), // auto rickshaw
    shape([[.35, .35, 0, .9, .42, .46, "#D93A32"], [-.4, .3, 0, .6, .4, .6, "#D93A32"], [.7, .77, .12, .08, .4, .08, "#30343B"], [-.4, .7, 0, .4, .3, .36, "#30343B"], ...wheels([.6], .32, .4), ...wheels([-.4], .42, .72)]), // tractor
    shape([[-.35, .3, 0, 1.7, 1, .95, "#F08A24"], [.85, .3, 0, .6, .8, .9, "#2D6CDF"], [1.12, .7, 0, .08, .3, .8, "#BFE6F5"], [-.35, 1.3, 0, 1.72, .08, .97, "#FFD42E"], ...wheels([-.8, .1, .85], .46, .38)]), // painted truck
  ],
  // campus
  buildings: [2, 3].map((floors) => shape([
    [0, 0, 0, 3.4, floors * .95, 2.6, "#B5543A"], [0, floors * .95, 0, 3.6, .16, 2.8, "#E8DCC8"],
    ...Array.from({ length: floors }, (_, f) => [-1.15, -.38, .38, 1.15].map((x) => [x, f * .95 + .25, 1.3, .46, .5, .06, "#9ED6EA"])).flat(),
    ...Array.from({ length: floors - 1 }, (_, f) => [0, (f + 1) * .95 - .04, 1.31, 3.4, .08, .08, "#E8DCC8"]),
  ])),
  hedge: shape([[0, 0, 0, 1.8, .5, .5, "#3C8B45"], [0, .5, 0, 1.6, .1, .36, "#57AD57"]]),
  lamp: shape([[0, 0, 0, .12, 1.7, .12, "#2E3440"], [0, 1.7, 0, .34, .3, .34, "#FFE9A3"], [0, 2, 0, .42, .08, .42, "#2E3440"]]),
  bench: shape([[0, .3, 0, 1.1, .1, .4, "#A8693E"], [0, .4, -.18, 1.1, .34, .08, "#A8693E"], [-.4, 0, 0, .1, .3, .3, "#2E3440"], [.4, 0, 0, .1, .3, .3, "#2E3440"]]),
  flowers: shape([[0, 0, 0, 1.2, .2, .6, "#4A9A4A"], [-.4, .2, .1, .2, .2, .2, "#FF6B8B"], [0, .2, -.1, .2, .2, .2, "#FFD42E"], [.4, .2, .1, .2, .2, .2, "#FF6B8B"]]),
  coin: shape([[0, 0, 0, .34, .46, .12, "#FFC928"], [0, -.06, 0, .2, .58, .12, "#FFC928"], [0, .1, .01, .12, .26, .13, "#FFF0A0"]]),
};

/** What drives along the lanes, in groups: every lane is a mix, and each group turns up equally often. */
const CARS_ONLY = MODELS.vehicles.slice(0, 3);
const TRAFFIC = {
  road: [MODELS.vehicles, MODELS.cycles, [MODELS.cow, MODELS.buffalo, MODELS.goat], [MODELS.bullockCart, MODELS.thela]],
  campus: [CARS_ONLY, MODELS.cycles],
};

/** The ground of one row. Neighbouring rows get slightly different shades, like a board. */
const GROUND = {
  grass: ["#8BCB57", "#82C24F"], field: ["#A97B4B", "#A07344"], lawn: ["#7CCB66", "#73C15E"], road: ["#565B6B", "#565B6B"],
};
const PATH = { grass: ["#DDB67C", "#D5AD72"], field: ["#DDB67C", "#D5AD72"], lawn: ["#E3D3BA", "#D9C7AB"] };
const groundCache = {};
function ground(type, odd, lastRoad) {
  return groundCache[type + odd + lastRoad] ||= shape(type === "road"
    ? [[0, -.5, 0, 44, .42, 1, GROUND.road[odd]], ...(lastRoad ? [] : Array.from({ length: 21 }, (_, i) => [i * 2.2 - 22, -.08, -.5, 1, .02, .1, "#F4F1DE"]))]
    : [[0, -.5, 0, 44, .5, 1, GROUND[type][odd]], [0, -.4, 0, 2.1, .43, 1, PATH[type][odd]]]);
}

/** A board with words on it (facing the camera). */
function sign(text, width, background, ink) {
  const cv = document.createElement("canvas"), c = cv.getContext("2d"), word = window.KhelGlyphs.pixel(text, ink);
  cv.width = word.width + 10; cv.height = word.height + 8;
  c.fillStyle = background; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(word, 5, 4);
  const map = new THREE.CanvasTexture(cv);
  map.magFilter = THREE.NearestFilter; map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, width * cv.height / cv.width), new THREE.MeshBasicMaterial({ map }));
}
function villageSign() {
  const g = new THREE.Group(), s = sign("ASAWARPUR", 3.1, "#1F7A4D", "#FFFFFF");
  s.position.set(0, 2.55, .08);
  g.add(mesh(shape([[-1.55, 0, 0, .16, 2.2, .14, "#D8D8D8"], [1.55, 0, 0, .16, 2.2, .14, "#D8D8D8"], [0, 2.1, 0, 3.4, .9, .1, "#F2F2F2"]])), s);
  return g;
}
function gate() {
  const g = new THREE.Group(), s = sign("ASHOKA", 3.6, "#7A1F2B", "#FFE9B8");
  s.position.set(0, 3.15, .46);
  g.add(mesh(shape([
    [-2.4, 0, 0, .9, 3.6, .9, "#B5543A"], [2.4, 0, 0, .9, 3.6, .9, "#B5543A"], [-2.4, 3.6, 0, 1.1, .2, 1.1, "#E8DCC8"], [2.4, 3.6, 0, 1.1, .2, 1.1, "#E8DCC8"],
    [0, 2.6, 0, 4, 1.1, .8, "#7A1F2B"], [0, 3.7, 0, 4.2, .16, 1, "#E8DCC8"],
    ...[-12.8, 12.8].flatMap((x) => [[x, 0, 0, 20, 1.1, .4, "#C4664A"], [x, 1.1, 0, 20, .14, .5, "#E8DCC8"]]),
  ])), s);
  return g;
}

/* ----------------------------------------------------------------- PEOPLE */
const face = (y) => [[-.16, y, -.31, .1, .13, .04, "#2B2A3C"], [.16, y, -.31, .1, .13, .04, "#2B2A3C"], [0, y - .14, -.31, .16, .05, .04, "#B4553F"]];
const PEOPLE = {
  boy: {
    leg: ["#C98A5B", "#2D3F73"], arm: ["#FFB52E", "#C98A5B"], hip: .42,
    body: [[0, .4, 0, .56, .16, .36, "#2D3F73"], [0, .54, 0, .56, .42, .36, "#FFB52E"], [0, .5, .27, .44, .46, .2, "#E5484D"], [0, .62, .39, .3, .2, .06, "#B9333A"],
      [0, .96, 0, .62, .54, .58, "#C98A5B"], [0, 1.44, 0, .66, .18, .62, "#2A1D18"], [0, 1.1, .26, .66, .4, .12, "#2A1D18"], ...face(1.16)],
  },
  girl: {
    leg: ["#B97A4E", "#FFFFFF"], arm: ["#FF6FA0", "#B97A4E"], hip: .42,
    body: [[0, .32, 0, .66, .26, .46, "#2E9E8F"], [0, .54, 0, .54, .42, .36, "#FF6FA0"], [0, .5, .27, .44, .44, .2, "#7B5BF2"],
      [0, .96, 0, .62, .54, .58, "#B97A4E"], [0, 1.44, 0, .66, .18, .62, "#1F1614"], [0, 1.02, .26, .66, .48, .12, "#1F1614"],
      [-.42, .74, .12, .17, .62, .17, "#1F1614"], [.42, .74, .12, .17, .62, .17, "#1F1614"], [-.42, .72, .12, .24, .12, .24, "#FFD42E"], [.42, .72, .12, .24, .12, .24, "#FFD42E"], ...face(1.16)],
  },
  teacher: { // a saree, a bun and big round glasses
    leg: ["#9A6240", "#7B2D8E"], arm: ["#F4C430", "#A56B45"], hip: .5,
    body: [[0, .3, 0, .74, .56, .54, "#7B2D8E"], [0, .3, 0, .77, .1, .57, "#F4C430"], [0, .84, 0, .66, .5, .42, "#F4C430"], [.14, .84, .02, .34, .54, .5, "#7B2D8E"],
      [0, 1.36, 0, .66, .58, .6, "#A56B45"], [0, 1.88, 0, .7, .18, .64, "#3A3436"], [0, 1.46, .28, .7, .46, .12, "#3A3436"], [0, 1.6, .46, .36, .36, .28, "#3A3436"],
      ...face(1.58), [-.17, 1.52, -.33, .27, .05, .04, "#FFFFFF"], [.17, 1.52, -.33, .27, .05, .04, "#FFFFFF"], [0, 1.72, -.33, .6, .05, .04, "#FFFFFF"], [0, 1.8, -.31, .1, .08, .04, "#D9363E"]],
  },
};
function person(who) {
  const P = PEOPLE[who], g = new THREE.Group(), limbs = {};
  const limb = (name, x, y, boxes) => { const m = mesh(shape(boxes), x, y, 0); limbs[name] = m; g.add(m); };
  const h = P.hip, leg = [[0, -h, 0, .2, h * .55, .2, P.leg[0]], [0, -h, -.04, .22, .1, .3, "#20202B"], [0, -h * .45, 0, .22, h * .45, .24, P.leg[1]]];
  limb("legL", -.15, h, leg); limb("legR", .15, h, leg);
  const sh = who === "teacher" ? 1.28 : .94, ax = who === "teacher" ? .42 : .36, arm = [[0, -.22, 0, .15, .22, .18, P.arm[0]], [0, -.44, 0, .14, .22, .16, P.arm[1]]];
  limb("armL", -ax, sh, arm);
  limb("armR", ax, sh, who === "teacher" ? [...arm, [0, -.6, -.12, .1, .36, .3, "#2D6CDF"]] : arm); // she carries her book
  g.add(mesh(shape(P.body)));
  return Object.assign(g, { limbs });
}
/** mode: "run" | "cheer" | "idle". `phase` is in steps (a whole number is standing still). */
function pose(p, mode, phase) {
  const s = Math.sin(phase * Math.PI), L = p.limbs, run = mode === "run";
  L.legL.rotation.x = run ? s * .95 : 0; L.legR.rotation.x = run ? -s * .95 : 0;
  if (mode === "cheer") { L.armL.rotation.set(0, 0, -2.6 + s * .3); L.armR.rotation.set(0, 0, 2.6 - s * .3); }
  else { L.armL.rotation.set(run ? -s * 1.1 : 0, 0, -.08); L.armR.rotation.set(run ? s * 1.1 : 0, 0, .08); }
}

/* ------------------------------------------------------------- the world */
/** Follow key frames [[time, value], ...] in straight lines. */
function keys(t, list) {
  const i = list.findIndex(([at]) => at > t);
  if (i < 0) return list[list.length - 1][1];
  if (i === 0) return list[0][1];
  const [t0, a] = list[i - 1], [t1, b] = list[i];
  return a + (b - a) * (t - t0) / (t1 - t0);
}

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.BasicShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color(GROUND.grass[0]);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -40, 80);
  camera.position.copy(CAMERA); camera.lookAt(0, 0, 0); camera.updateMatrixWorld();
  const right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
  camera.matrixWorld.extractBasis(right, up, back);
  const sky = new THREE.HemisphereLight("#FFFFFF", "#C9B48E", 1.9), sun = new THREE.DirectionalLight("#FFF1D6", 2.5);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.002;
  Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 14, bottom: -14, near: 1, far: 50 });
  scene.add(sky, sun, sun.target);

  const LEAP = .5, STUMBLE = 1.15; // seconds
  const LANE = 48, CARS = 6, GAP = 4.6; // a lane goes round in this many rows, with this many cars, at least this far apart (the rest is shared out unevenly)
  const CLEAR = 1.7;           // how close a car may come to somebody it gives way to
  const TOUCH = .15;           // this near a car's bumper counts as a hit (forgiving: the runner is wider)
  let W = 390, H = 844;
  let runner = person("boy"), look = "boy";
  const teacher = person("teacher"), coin = mesh(MODELS.coin);
  coin.visible = false; scene.add(runner, teacher, coin);

  const rows = new Map(); // n -> { group, traffic }
  let stops = [], target = 0, from = 0; // where the runner stops: kerbs and lanes; the one it is going to; the one it stood on last
  let nextRow = 0, dist = 0, speed = 0, time = 0, teacherSteps = 0, place = "road", chunk = { type: "grass", left: 3 }, busy = [], signAt = 0, roads = null;
  let leapT = 0, tripT = STUMBLE, thrown = 0, coinT = 0, gap = NO_TEACHER, turn = 0, creep = 0;

  /* What the game sets each moment. */
  const world = {
    speed: 0,             // rows per second while running to the next stop
    traffic: 1,           // how fast the traffic is (1 = the speeds in TRAFFIC)
    patience: Infinity,   // seconds until the traffic may reach a runner standing in a lane. Infinity: it waits
    onHit: null,          // called with the number of rows the runner was thrown back
    gap: NO_TEACHER,      // how many rows behind the teacher should be
    creep: 0,             // how many rows the view is ahead of the runner
    mode: "run",          // "run" | "cheer" (stop and celebrate, facing the player)
    village: 1,           // 1 = in the village, 0 = out in the fields (the look of new road rows)
    NO_TEACHER,
    setLook(who) { if (who === look) return; look = who; scene.remove(runner); runner = person(who); scene.add(runner); },
    /** Start again: "road" at the Asawarpur sign, or "campus" just inside the gate. `lanes`: how wide each road is (none: endless roads). */
    reset(where, lanes) {
      for (const r of rows.values()) scene.remove(r.group);
      rows.clear();
      place = where; dist = target = from = 0; stops = []; roads = lanes && lanes.slice(); nextRow = -BEHIND; busy = Array(8).fill(-99); chunk = { type: where === "road" ? "grass" : "lawn", left: BEHIND + 1 }; // the first road is right ahead
      signAt = where === "road" ? (roads ? roads[0] : 1) + 1 : null; leapT = coinT = creep = world.creep = 0; tripT = STUMBLE; world.patience = Infinity; gap = world.gap = NO_TEACHER; world.mode = "run"; world.village = 1; speed = 0;
      if (where === "campus") { chunk.left -= 5; fill(-5); world.openGate(lanes); }
      fill();
    },
    /** The road is finished: the gate comes into view and everything after it is campus. The runner runs through it to the first kerb there. */
    openGate(lanes) {
      fill(Math.max(...busy)); // finish any house that is half way through
      addRow(gate(), nextRow); place = "campus"; chunk = { type: "lawn", left: 4 }; busy.fill(nextRow); roads = lanes.slice();
      target = nextRow + 3;
    },
    get running() { return dist < target; },
    get tripping() { return tripT < STUMBLE; },
    /** Is the runner in a lane, or on its way into one? */
    get onRoad() { return isRoad(target); },
    /** Never stop (behind the menu). */
    jog() { target = Infinity; },
    /** A right answer: on to the next stop. Off the road it is a big spinning leap. After the last road, just clear of it. */
    leap() { target = stops.find((n) => n > target) ?? target + 4; coinT = .7; if (!isRoad(target)) leapT = LEAP; fill(target + AHEAD); },
    update,
    resize(w, h) {
      W = w; H = h;
      // Rows that fit across: 8.6 on an upright phone; on wider screens as many as keep 14 up the screen (11 if it is very low).
      const vw = Math.min(34, Math.max(8.6, (h < 500 ? 11 : 14) * w / h)), vh = vw * h / w;
      camera.left = -vw / 2; camera.right = vw / 2; camera.top = vh / 2; camera.bottom = -vh / 2; camera.updateProjectionMatrix();
      sun.shadow.camera.right = Math.max(13, vw / 2 + 5); sun.shadow.camera.left = -sun.shadow.camera.right; sun.shadow.camera.updateProjectionMatrix();
      renderer.setSize(Math.round(vw / PIXEL), Math.round(vh / PIXEL), false);
    },
    /** Where the runner is on the screen, in CSS pixels. */
    runnerAt() { const v = runner.position.clone().setY(1).project(camera); return { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * H }; },
    /** Draw a person facing the player into a 2D canvas (the boy / girl picker). */
    portrait(target, who) {
      const s = new THREE.Scene(), p = person(who), c = new THREE.OrthographicCamera(-.8, .8, 1, -1, -10, 10);
      p.rotation.y = Math.PI - .35; pose(p, "idle", 0);
      s.add(p, new THREE.HemisphereLight("#FFFFFF", "#DDCCB0", 2.2)); const l = new THREE.DirectionalLight("#FFFFFF", 2); l.position.set(2, 4, 5); s.add(l);
      s.background = new THREE.Color("#CDEBFA"); c.position.set(0, 1.35, 1.2); c.lookAt(0, .8, 0);
      renderer.setSize(target.width, target.height, false); renderer.render(s, c);
      target.getContext("2d").drawImage(canvas, 0, 0);
      world.resize(W, H);
    },
  };

  /* ---- rows */
  const isRoad = (n) => !!rows.get(n)?.traffic;
  function addRow(landmark, n) {
    const type = landmark && landmark.isGroup ? (place === "road" ? "grass" : "lawn") : chunk.type;
    const group = new THREE.Group(), odd = Math.abs(n) % 2;
    group.position.z = -n;
    group.add(mesh(ground(type, odd, type === "road" && chunk.left === 1)));
    const row = { group, traffic: null };
    if (type === "road") { if (!isRoad(n - 1)) stops.push(n - 1); stops.push(n); }
    if (landmark) group.add(landmark);
    else if (type === "road") {
      const dir = Math.random() < .5 ? 1 : -1, extra = Array.from({ length: CARS }, () => Math.random() ** 2), spare = (LANE - CARS * GAP) / extra.reduce((a, b) => a + b);
      let at = between(0, LANE), last;
      row.traffic = { dir, off: 0, speed: between(1.9, 3.7), beat: between(.7, 1.3), list: extra.map((e) => {
        let kind; do kind = pick(pick(TRAFFIC[place])); while (kind === last); // never two the same in a row
        const v = mesh(last = kind, 0, -.08, 0); v.rotation.y = dir > 0 ? 0 : Math.PI; kind.computeBoundingBox();
        v.userData = { at, half: kind.boundingBox.max.x }; at += GAP + e * spare; group.add(v); return v;
      }) };
    } else (place === "road" ? roadRow : campusRow)(group, n, type);
    scene.add(group); rows.set(n, row); nextRow = n + 1;
  }
  function fill(to = dist + AHEAD) {
    while (nextRow <= to) {
      addRow(null, nextRow);
      if (--chunk.left <= 0) chunk = nextChunk(chunk.type);
    }
    for (const [n, r] of rows) if (n < dist - BEHIND) { scene.remove(r.group); rows.delete(n); }
    stops = stops.filter((n) => n > dist - BEHIND); // a hit sends the runner back over a few
  }
  function nextChunk(last) {
    if (last !== "road" && (!roads || roads.length)) return { type: "road", left: roads ? roads.shift() : 1 };
    if (place === "campus") return { type: "lawn", left: 5 }; // long enough for the teacher to wait on
    return { type: Math.random() < world.village ? "grass" : pick(["field", "field", "grass"]), left: 4 };
  }
  /** Put things `size` rows deep on both sides, where it is free and they fit before the next road; again and again further out, for wide screens. */
  function side(group, n, make) {
    for (let i = 0; i < busy.length; i++) {
      if (n <= busy[i]) continue;
      const it = make(); if (!it) continue;
      const [geometry, x, size, spin] = it;
      if (size > chunk.left) continue;
      const m = mesh(geometry, (x + (i >> 1) * 4.6) * (i % 2 ? 1 : -1), 0, -(size - 1) / 2);
      if (spin) m.rotation.y = spin;
      group.add(m); busy[i] = n + size - 1;
    }
  }
  // Tall things keep away from the row a road follows, so they never hide what is coming.
  function roadRow(group, n, type) {
    if (n === signAt) { group.add(villageSign()); busy[0] = busy[1] = n; } // over the path
    const r = Math.random;
    if (type === "field") return side(group, n, () => [chunk.crop ||= pick([MODELS.mustard, MODELS.wheat]), 3.4, 1]);
    side(group, n, () => {
      if (r() < .6 * world.village && chunk.left >= 4) return [pick(MODELS.houses), 3.3, 3];
      const k = r();
      if (k < .4) return chunk.left > 2 && [pick(MODELS.trees), between(1.9, 4), 1];
      if (k < .5) return [MODELS.cow, between(2.1, 3.4), 1, r() < .5 ? .5 : Math.PI - .4];
      if (k < .58) return [MODELS.hay, between(2.1, 3.6), 1];
      if (k < .63) return [MODELS.pump, 1.9, 1];
      return null;
    });
  }
  function campusRow(group, n) {
    side(group, n, () => {
      const k = Math.random();
      if (k < .5 && chunk.left >= 5) return [pick(MODELS.buildings), 3.7, 3];
      if (k < .55) return chunk.left > 2 && [pick(MODELS.trees), between(2, 3.6), 1];
      if (k < .68) return [MODELS.hedge, 2.3, 1];
      if (k < .78) return [MODELS.lamp, 1.5, 1];
      if (k < .86) return [MODELS.bench, 2, 1];
      if (k < .94) return [MODELS.flowers, 1.9, 1];
      return null;
    });
  }

  /* ---- traffic */
  /** How far a car is past the path, in the direction it drives (minus: still coming). */
  const along = (t, v) => (((t.off + v.userData.at + LANE / 2) % LANE) + LANE) % LANE - LANE / 2;
  /** Cars slow down or hurry a little so that they never touch the teacher, or the runner behind the menu. */
  function giveWay(n, t, at, dt) {
    const away = n - at;
    if (away < -.75 || n > target + 1) return;
    const eta = Math.abs(away) < .75 ? 0 : away / Math.max(speed, 1);
    if (eta > .6) return;
    const near = t.list.map((v) => along(t, v) + t.speed * eta).reduce((a, b) => (Math.abs(a) < Math.abs(b) ? a : b));
    if (Math.abs(near) < CLEAR) t.off += ((near < 0 ? -CLEAR : CLEAR) - near) * Math.min(1, dt / Math.max(eta, dt));
  }
  function drive(n, t, dt) {
    let v = t.speed * world.traffic * (1 + .4 * Math.sin(time * t.beat + t.beat * 99)); // hurries and dawdles
    if (n === from && dist < n + .6) { // the runner stands here: the next car takes its time, and arrives when patience runs out
      const free = Math.min(...t.list.map((c) => -along(t, c) - c.userData.half - TOUCH).filter((k) => k > 0));
      v = Math.min(v, free / Math.max(world.patience, .001));
    }
    t.off += v * dt;
    if (target === Infinity) giveWay(n, t, dist, dt);
    if (teacher.visible && n !== from && n !== target) giveWay(n, t, dist - gap, dt);
    for (const c of t.list) c.position.x = t.dir * along(t, c);
  }
  /** Has something in the runner's lane touched it? Then it stumbles back to the kerb. */
  function collide() {
    const n = Math.round(dist), t = rows.get(n)?.traffic;
    if (!t || target === Infinity || !t.list.some((c) => Math.abs(along(t, c)) < c.userData.half + TOUCH)) return;
    let kerb = n; while (isRoad(kerb)) kerb--;
    const back = target - kerb;
    thrown = dist - kerb; dist = target = from = kerb; tripT = leapT = coinT = 0;
    creep += thrown; gap = Math.max(GAP_MIN, gap - thrown); // the view and the teacher stay where they are, then ease back
    world.onHit?.(back);
  }

  /* ---- every frame */
  function update(dt) {
    time += dt;
    const cheer = world.mode === "cheer" && dist >= target, ease = (k) => Math.min(1, dt * k);
    if (leapT > 0) leapT = Math.max(0, leapT - dt);
    tripT = Math.min(STUMBLE, tripT + dt);
    if (coinT > 0) coinT = Math.max(0, coinT - dt);
    speed = dist < target ? speed + (Math.min(world.speed, 2 + (target - dist) * 9) - speed) * ease(16) : 0; // quick off the kerb, soft landing
    const was = dist - gap;
    dist = Math.min(target, dist + speed * dt); fill();
    gap += (world.gap - gap) * ease(world.gap < gap ? 2.2 : 3);
    teacherSteps += Math.max(Math.abs(dist - gap - was) * .8, dt * 1.5); // she tiptoes while the child thinks

    if (dist === target) from = dist;
    for (const [n, r] of rows) if (r.traffic) drive(n, r.traffic, dt);
    collide();

    // the runner hops one row at a time; getting off a road is a big spinning leap
    const leap = leapT > 0 ? 1 - leapT / LEAP : 0, hop = Math.abs(Math.sin(dist * Math.PI)) * .28;
    // hit: fly back to the kerb, sit down with a bump, get up
    const trip = tripT < STUMBLE, out = keys(tripT, [[0, thrown], [.4, -.35], [.85, -.35], [1.1, 0]]);
    const tilt = keys(tripT, [[0, 0], [.4, 1.15], [.85, 1.15], [1.1, 0]]);
    turn += ((cheer ? Math.PI : 0) - turn) * ease(8);
    runner.position.set(0, cheer ? Math.abs(Math.sin(time * 7)) * .35 : leap ? Math.sin(leap * Math.PI) * 1.5 : trip ? keys(tripT, [[0, 0], [.2, .9], [.4, 0]]) : hop, -dist - (trip ? out : 0));
    runner.scale.y = dist < target || trip ? 1 : 1 + Math.sin(time * 7) * .035; // ready to go
    runner.rotation.set(trip ? tilt : 0, turn + leap * Math.PI * 2, 0);
    pose(runner, cheer || (trip && tripT < .9) ? "cheer" : "run", cheer ? time * 3 : trip ? time * 6 : dist);
    coin.visible = coinT > 0; coin.position.set(0, 2 + (1 - coinT / .7) * 1.6, -dist); coin.rotation.y = time * 12;

    teacher.visible = gap < NO_TEACHER - .5;
    teacher.position.set(cheer ? 1.05 : 0, Math.abs(Math.sin(cheer ? time * 6 : teacherSteps * Math.PI)) * .22, -dist + gap);
    teacher.rotation.y = turn; pose(teacher, cheer ? "cheer" : "run", cheer ? time * 3 : teacherSteps);

    creep += (world.creep - creep) * ease(5);
    // Camera: follow the runner in whole pixels, so still things do not shimmer.
    const p = new THREE.Vector3(0, 0, -dist - creep), snap = (v) => Math.round(v / PIXEL) * PIXEL, a = snap(p.dot(right)), b = snap(p.dot(up));
    camera.position.copy(right).multiplyScalar(a).addScaledVector(up, b).addScaledVector(back, p.dot(back));
    sun.position.set(-6, 14, p.z + 5); sun.target.position.set(0, 0, p.z - 2);
    renderer.render(scene, camera);
  }

  world.reset("road");
  return world;
}
