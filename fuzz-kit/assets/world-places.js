// Places: the island with the stations, the cottage, the lonely block and the mine. Only ground and buildings here, nothing moves.
"use strict";
import { box, bake, dice, Heights, sheet } from "./world-blocks.js";
import { around, arrange, Curtain } from "./world-order.js";
import { HOUSES, LAMP, ORDER, PARTS } from "./world-stations.js";

const B = 16;
const key = (x, y, z) => `${x},${y},${z}`;

// The rails go in a zigzag, so on the screen they run from left to right. A station takes 96 points of the screen width and the next one begins 112 points further:
// a far station never stands behind a near one. The step in the middle of each climb gives this width without making the island taller.
export const START = 8, STEP = 7, WAIT = 1.6;  // cells to the first station, between stations, to the platform
export const CORNERS = ORDER.map((_, i) => { const p = STEP * (i >> 1); return i % 2 ? [p + 1, 1 - p - STEP] : [p, -p]; });  // the cell where the cart stops
const ROUTE = (() => {
  const out = [], go = (n, dx, dy) => { for (; n; n--) { const [x, y] = out.at(-1); out.push([x + dx, y + dy]); } };
  out.push([-START, 0]); go(START, 1, 0);
  for (let i = 1; i < ORDER.length; i += 2) { go(STEP - 1, 0, -1); go(1, 1, 0); go(1, 0, -1); go(STEP - 1, 1, 0); }
  return out;
})();
export const END = ROUTE.length - 1;
const heading = (i) => { const [a, b] = i < END ? [ROUTE[i], ROUTE[i + 1]] : [ROUTE[END - 1], ROUTE[END]]; return [b[0] - a[0], b[1] - a[1]]; };
export function onRails(s) {  // place on the way, s cells from its beginning. A bend is a curve, the speed keeps its direction there
  s = Math.max(0, Math.min(END, s));
  const i = Math.round(s), k = s - i, [x, y] = ROUTE[i], [ax, ay] = heading(Math.max(0, i - 1)), [bx, by] = heading(i);
  if (ax === bx) return [x + ax * k, y + ay * k];
  const t = k + 0.5, p = -(1 - t) * (1 - t) / 2, q = t * t / 2;
  return [x + ax * p + bx * q, y + ay * p + by * q];
}
const PUSH = 5;  // cells per second²
export function roll(c, dt) {  // moves the cart { cart, speed: { v, goal, top } } for dt seconds: speeds up, brakes, turns round. true – arrived
  const m = c.speed, left = m.goal - c.cart, want = Math.sign(left) * Math.min(m.top, Math.sqrt(2 * PUSH * Math.abs(left)), Math.abs(left) * 8);
  m.v += Math.max(-PUSH * 2 * dt, Math.min(PUSH * 2 * dt, Math.abs(want) > Math.abs(m.v) && want * m.v >= 0 ? Math.max(-PUSH * dt, Math.min(PUSH * dt, want - m.v)) : want - m.v));
  c.cart += m.v * dt;
  if (Math.abs(m.goal - c.cart) > 0.004) return false;
  c.cart = m.goal;
  return true;
}
// Two paths for the helpers along the near side of the rails: one to the right, one to the left. Nobody walks on the rails and nobody meets head-on
export const LANES = { 1: 18.5, "-1": 34.5 };
export function onLane(s, way) { const [x, y] = onRails(s); return [x * B + LANES[way], y * B + LANES[way]]; }

// Where the helpers rest: three free cells at each station, off the paths
export const REST = CORNERS.map(([x, y], i) => (i === 8 ? [[x - 1, y + 3], [x - 3, y + 3], [x - 2, y + 3]] : i === 5 ? [[x + 2, y + 4], [x + 2, y + 6], [x + 2, y + 5]] : i % 2 ? [[x + 2, y + 4], [x + 4, y + 2], [x + 2, y + 5]] : [[x + 3, y - 1], [x + 3, y - 3], [x + 3, y - 2]]));
export const LAWN = [298, -261];  // the bug walks from here
export const PALLET = [184, -152];  // ready harnesses

// Layers: a map of cells and the bricks with open faces
class Ground {
  constructor() { this.cells = new Map(); this.water = new Map(); this.models = []; this.sprigs = []; this.trees = []; this.dock = new Set(); this.sun = true; }
  set(x, y, z, t) { this.cells.set(key(x, y, z), t); }
  sprig(x, y, z, list) { this.sprigs.push({ id: key(x, y, z), list }); }  // a flower, grass or a stone: grows on its block and goes away with it
  get(x, y, z) { return this.cells.get(key(x, y, z)); }
  list() {
    const out = [];
    for (const [k, t] of this.cells) {
      const [x, y, z] = k.split(",").map(Number);
      const only = (this.get(x, y, z + 1) ? 0 : 1) | (this.get(x, y + 1, z) ? 0 : 2) | (this.get(x + 1, y, z) ? 0 : 4);
      if (only) out.push({ ...box(x * B, y * B, z * B, B, B, B, t, only), order: x + y + z, rim: z < 0 });
    }
    return out.sort((a, b) => a.order - b.order);
  }
  // The bottom of the floating island: the farther from the edge, the deeper
  hang(top, seed, deep = 4) {
    const r = dice(seed), cells = [...top.keys()], edge = new Map();
    let ring = cells.filter((k) => { const [x, y] = k.split(",").map(Number); return [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => !top.has(`${x + a},${y + b}`)); });
    for (const k of ring) edge.set(k, 0);
    for (let d = 1; ring.length; d++) {
      const next = [];
      for (const k of ring) { const [x, y] = k.split(",").map(Number); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${x + a},${y + b}`; if (top.has(n) && !edge.has(n)) { edge.set(n, d); next.push(n); } } }
      ring = next;
    }
    const ores = ["oregold", "oreblue", "oregreen", "orered"];
    for (const [k, t] of top) {
      const [x, y] = k.split(",").map(Number), d = Math.min(deep, 1 + Math.floor(edge.get(k) * 0.85 + r() * 1.7));
      this.set(x, y, -1, t);
      for (let z = 2; z <= d; z++) this.set(x, y, -z, z === 2 ? "dirt" : r() < 0.07 ? ores[Math.floor(r() * 4)] : r() < 0.5 ? "stone" : "deep");
    }
  }
}

function flower(x, y, c, h = 3) { return [box(x + 1, y + 1, 0, 1, 1, h, "forest"), box(x, y, h, 3, 3, 2, c), box(x + 1, y + 1, h + 2, 1, 1, 1, "yellow")]; }
function tuft(x, y) { return [box(x, y, 0, 1, 1, 4, "lime"), box(x + 2, y + 1, 0, 1, 1, 3, "green"), box(x + 1, y + 3, 0, 1, 1, 5, "lime")]; }
function shroom(x, y) { return [box(x + 1, y + 1, 0, 2, 2, 3, "cream"), box(x, y, 3, 4, 4, 2, "red"), box(x + 1, y + 1, 5, 1, 1, 1, "white")]; }
function rock(x, y) { return [box(x, y, 0, 8, 7, 5, "cobble"), box(x + 6, y + 5, 0, 5, 5, 3, "stone")]; }
function bush(x, y) { return [box(x, y, 0, 11, 11, 6, "leaf"), box(x + 2, y + 2, 6, 7, 7, 3, "leaf"), box(x + 7, y + 3, 6, 2, 2, 2, "red"), box(x + 2, y + 9, 5, 2, 2, 2, "red")]; }
function lantern(x, y) { return [box(x + 1, y + 1, 0, 2, 2, 14, "dark"), box(x, y, 14, 4, 4, 5, "warn"), box(x, y, 19, 4, 4, 1, "dark")]; }
const move = (list, x, y, z) => list.map((b) => ({ ...b, x: b.x + x, y: b.y + y, z: b.z + z }));

// ── The big island ──
export function island() {
  const g = new Ground(), r = dice(2024), top = new Map(), noise = Array.from({ length: 120 }, () => r() * 2 - 1);
  const busy = new Set();  // cells of buildings, rails and paths: nothing is planted here
  for (let u = -13; u <= 71; u++) for (let v = -14; v <= 8; v++) {
    if ((u + v) & 1) continue;
    const q = (u - 29) / 42.5, half = 9.7 * Math.sqrt(Math.max(0, 1 - q * q * q * q)) + noise[u + 13] * 0.7;
    if (Math.abs(v + 2.9) <= half) top.set(`${(u + v) / 2},${(v - u) / 2}`, noise[(u * 7 + v * 3 + 400) % 90] > 0.1 ? "grass" : "grass2");
  }
  const lay = (x, y, t) => { top.set(`${x},${y}`, t); busy.add(`${x},${y}`); };
  const seen = [];  // cells that have to stay in sight: no tree grows in front of them
  const plain = (x0, y0, x1, y1) => { for (let x = Math.floor(x0 / B); x * B < x1; x++) for (let y = Math.floor(y0 / B); y * B < y1; y++) { if (!top.has(`${x},${y}`)) top.set(`${x},${y}`, "grass"); busy.add(`${x},${y}`); seen.push([x - y, x + y]); } };
  for (let s = 0; s <= END; s += 0.25) for (const way of [1, -1]) { const [x, y] = onLane(s, way); plain(x, y, x + 12, y + 12); }
  for (const [x, y] of REST.flat()) plain(x * B, y * B, x * B + B, y * B + B);
  plain(LAWN[0], LAWN[1] - 24, LAWN[0] + 66, LAWN[1] + 18);
  plain(PALLET[0], PALLET[1], PALLET[0] + 40, PALLET[1] + 40);
  ROUTE.forEach(([x, y], i) => { const [ax] = heading(Math.max(0, i - 1)), [bx] = heading(i); lay(x, y, ax === bx ? (ax ? "railx" : "raily") : ax ? "railnw" : "railse"); seen.push([x - y, x + y]); });
  for (const [x, y] of CORNERS) for (let a = 1; a <= 3; a++) for (let b = 1; b <= 3; b++) lay(x - a, y - b, "gravel");
  // The lake on the right and two ponds: the water is lower than the shore and falls over the edge of the island
  const wet = (x, y) => { const k = `${x},${y}`; if (top.has(k) && !busy.has(k)) { g.water.set(k, true); busy.add(k); } };
  for (let u = 61; u <= 71; u++) for (let v = -9; v <= 5; v++) if (!((u + v) & 1) && Math.hypot((u - 65.5) / 4.6, (v + 1.5) / 5.4) < 1) wet((u + v) / 2, (v - u) / 2);
  for (const far of [0, 21]) for (const [x, y] of [[5, -3], [4, -2], [5, -2], [6, -2], [5, -1], [6, -1]]) wet(x + far, y - far);
  for (const k of g.water.keys()) { const [x, y] = k.split(",").map(Number); for (const [a, b] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1]]) { const n = `${x + a},${y + b}`, t = top.get(n); if (t?.startsWith("grass") && !g.water.has(n)) top.set(n, "sand"); } }
  const dry = new Map([...top].filter(([k]) => !g.water.has(k)));
  g.hang(top, 77, 4);
  for (const k of g.water.keys()) { const [x, y] = k.split(",").map(Number); g.cells.delete(key(x, y, -1)); if (!g.get(x, y, -2)) g.set(x, y, -2, "dirt"); }
  // Hills behind the near stations, in the gaps between the far ones
  const planted = [], alone = (x, y) => planted.every(([a, b]) => Math.max(Math.abs(a - x), Math.abs(b - y)) > 1), plant = (x, y, z, crown) => { planted.push([x, y]); g.trees.push([x, y, z, crown]); };
  for (const k of dry.keys()) {
    const [x, y] = k.split(",").map(Number), u = x - y, v = x + y, near = Math.abs(((u + 7) % 14 + 14) % 14 - 7);
    if (busy.has(k) || near > 4 || v > -9) continue;
    const h = v <= -11 && near < 4 ? 2 : 1;
    for (let z = 0; z < h; z++) g.set(x, y, z, z === h - 1 ? "grass" : "dirt");
    busy.add(k);
    const open = Math.abs(((u + 14) % 28 + 28) % 28 - 14) <= 3, roll = r(), crown = ["leaf", "pine", "leaf", "gold", "pink"][Math.floor(r() * 5)];
    // Gaps without trees show the sun and the moon. Behind the chest the trees are green: fireworks are lost against pink and yellow
    if (open) { if (roll < 0.5) g.sprig(x, y, h - 1, move(bush(x * B + 2, y * B + 2), 0, 0, h * B)); }
    else if (roll < 0.6 && u > -7 && near < 4 && alone(x, y)) plant(x, y, h, u > 44 && (crown === "gold" || crown === "pink") ? "pine" : crown);
  }
  // The platform at the beginning of the way
  const put = (list) => g.models.push(...list);
  for (const [x, y] of [[-8, -1], [-7, -1], [-6, -1], [-8, -2], [-7, -2], [-6, -2]]) busy.add(`${x},${y}`);
  put([box(-128, -32, 0, 48, 30, 4, "planks"), box(-128, -34, 0, 48, 2, 14, "dark"), box(-126, -32, 4, 3, 3, 24, "log"), box(-85, -32, 4, 3, 3, 24, "log"), box(-131, -36, 28, 54, 16, 3, "cloth"), box(-131, -36, 31, 54, 8, 3, "roofgreen"),
    box(-122, -28, 4, 9, 9, 9, "crate"), ...move(lantern(0, 0), -86, -8, 4)]);
  // The pier
  for (let y = -35; y <= -30; y++) { put([box(30 * B, y * B, 0, B, B, 2, "planks"), box(30 * B, y * B + 2, -3, 3, 3, 3, "log"), box(30 * B + 13, y * B + 2, -3, 3, 3, 3, "log")]); busy.add(`30,${y}`); g.dock.add(`30,${y}`); }
  busy.add("29,-29"); busy.add("30,-29");
  put([box(29 * B, -29 * B, 0, 32, 16, 1, "planks"), ...move(lantern(0, 0), 31 * B - 5, -35 * B + 1, 2), box(28 * B + 16, -28 * B + 2, 0, 2, 12, 10, "hazard")]);
  put([box(PALLET[0], PALLET[1], 0, 40, 40, 2, "planks")]);
  // Lanterns stand between the stations and at the front, away from the paths
  g.lights = [[-84, -6, 24, "#ffc65c"], [31 * B - 3, -35 * B + 3, 20, "#ffc65c"]];
  for (const [x, y] of [[3, -8], [10, -15], [17, -22], [24, -29], [8, -2], [15, -9], [22, -16], [29, -23], [-4, 4]]) { const k = `${x},${y}`; if (!dry.has(k)) continue; busy.add(k); put(move(lantern(0, 0), x * B + 6, y * B + 6, 0)); g.lights.push([x * B + 8, y * B + 8, 16, "#ffc65c"]); }
  // Small things: flowers, grass, mushrooms, stones, and trees where they hide nothing
  const free = (u, v) => seen.every(([a, b]) => Math.abs(a - u) > 2.6 || b > v + 1 || b < v - 6);
  for (const [k, t] of dry) {
    const [x, y] = k.split(",").map(Number), v = x + y;
    if (busy.has(k) || t === "sand") continue;
    const a = r(), px = x * B + 2 + Math.floor(r() * 8), py = y * B + 2 + Math.floor(r() * 8), grow = (list) => g.sprig(x, y, -1, list);
    if (v > 1 && x - y < 56 && a < 0.5 && free(x - y, v) && alone(x, y)) plant(x, y, 0, ["leaf", "pine", "gold", "pink"][Math.floor(r() * 4)]);
    else if (a < 0.2) grow(flower(px, py, ["red", "white", "violet", "pink", "yellow"][Math.floor(r() * 5)]));
    else if (a < 0.42) grow(tuft(px, py));
    else if (a < 0.46) grow(shroom(px, py));
    else if (a < 0.5) grow(rock(px, py));
  }
  for (const [x, y, crown] of [[-10, 0, "leaf"], [-9, 2, "gold"], [-11, -2, "pine"]]) if (dry.has(`${x},${y}`) && alone(x, y)) plant(x, y, 0, crown);
  g.stations = ORDER.map((id, i) => ({ id, x: (CORNERS[i][0] - 3) * B, y: (CORNERS[i][1] - 3) * B }));
  g.view = { x0: -13, x1: 71, y0: -13, y1: 7 };
  return g;
}

function round(g, radius, seed, wobble = 0.8, deep = 4) {
  const r = dice(seed), top = new Map(), n = Math.ceil(radius) + 1;
  for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) if (Math.hypot(x, y) + (r() - 0.5) * wobble <= radius) top.set(`${x},${y}`, r() < 0.6 ? "grass" : "grass2");
  g.hang(top, seed + 1, deep);
  return top;
}

// ── The cottage: sign-in page ──
export function cottage() {
  const g = new Ground(), top = round(g, 5.4, 5, 0.9, 5), r = dice(9), put = (l) => g.models.push(...l);
  for (const [x, y] of [[-1, 4], [-2, 4], [-2, 5], [-1, 5], [-2, 3], [-1, 3], [-3, 4], [-3, 3]]) if (top.has(`${x},${y}`)) { g.water.set(`${x},${y}`, true); g.cells.delete(key(x, y, -1)); if (!g.get(x, y, -2)) g.set(x, y, -2, "dirt"); }
  for (const [x, y] of [[1, 2], [1, 3], [1, 4], [2, 4], [1, 5]]) if (top.has(`${x},${y}`)) g.set(x, y, -1, "gravel");
  put([box(-32, -32, 0, 64, 56, 3, "cobble"), box(-30, -30, 3, 60, 52, 30, "planks"), ...[[-31, 19], [27, 19], [27, -31]].map(([x, y]) => box(x, y, 3, 4, 4, 32, "log")),
    box(14, 22, 3, 14, 1, 16, "door"), box(-6, 22, 9, 16, 1, 16, "windowoff"), box(-26, 22, 9, 16, 1, 16, "windowoff"), box(30, -6, 9, 1, 16, 16, "windowoff"), box(30, -26, 9, 1, 16, 16, "windowoff"), box(12, 22, 20, 18, 8, 2, "roofgreen"),
    ...[0, 1, 2, 3, 4, 5].map((i) => box(-36, -36 + i * 5, 33 + i * 5, 72, 64 - i * 10, 5, "roofgreen")), box(-24, -9, 63, 10, 10, 18, "brick"), box(-26, -11, 81, 14, 14, 3, "plate"),
    ...move(lantern(0, 0), 8, 46, 0), box(36, 30, 0, 12, 12, 12, "p12")]);
  for (const k of top.keys()) {
    const [x, y] = k.split(",").map(Number);
    if (g.water.has(k) || (x >= -3 && x <= 2 && y >= -3 && y <= 2) || g.get(x, y, -1) === "gravel" || (x >= 2 && y <= 3 && y >= 1)) continue;
    const a = r();
    if (a < 0.3) g.sprig(x, y, -1, flower(x * B + 5, y * B + 5, ["red", "white", "violet", "yellow"][Math.floor(r() * 4)])); else if (a < 0.6) g.sprig(x, y, -1, tuft(x * B + 6, y * B + 4));
  }
  g.trees = [[-4, -4, 0, "pine"], [-4, 1, 0, "leaf"], [3, -4, 0, "pink"], [4, -2, 0, "gold"]].filter(([x, y]) => top.has(`${x},${y}`));
  g.lights = [[10, 48, 16, "#ffc65c"]];
  g.windows = [["winleft", -6, 22, 9], ["winleft", -26, 22, 9], ["winright", 30, -6, 9], ["winright", 30, -26, 9]];
  g.chimney = [-21, -6, 85];
  g.view = { x0: -7, x1: 7, y0: -10, y1: 9 };
  return g;
}

// ── Nothing found: a glade and one block ──
export function lonely() {
  const g = new Ground(), top = round(g, 3.3, 21, 0.7, 4), r = dice(31);
  for (const k of top.keys()) {
    const [x, y] = k.split(",").map(Number), a = r();
    if (Math.abs(x) + Math.abs(y) < 2) continue;
    if (a < 0.35) g.sprig(x, y, -1, tuft(x * B + 6, y * B + 5)); else if (a < 0.5) g.sprig(x, y, -1, flower(x * B + 6, y * B + 6, r() < 0.5 ? "white" : "yellow"));
  }
  g.surprise = true;  // the scene draws this block: it can be broken, somebody lives inside
  g.lights = []; g.view = { x0: -4, x1: 4, y0: -5, y1: 5 };
  return g;
}

// ── The mine: stone all around ──
export function mine() {
  const g = new Ground(), r = dice(44), put = (l) => g.models.push(...l), stone = () => (r() < 0.16 ? "cobble" : r() < 0.34 ? "deep" : "stone");
  for (let x = -14; x <= 17; x++) for (let y = -14; y <= 17; y++) {
    const wall = x <= -5 || y <= -5, high = wall ? 5 + Math.max(0, Math.min(3, Math.floor((-5 - Math.min(x, y)) / 2))) : 0;
    g.set(x, y, -1, stone());
    for (let z = 0; z < high; z++) g.set(x, y, z, stone());
  }
  for (const [x, y, z] of [[1, -5, 0], [1, -5, 1], [2, -5, 0], [2, -5, 1]]) { g.cells.delete(key(x, y, z)); g.set(x, y - 1, z, "deep"); }  // a burrow in the wall
  for (const [x, y] of [[4, -4], [-4, 3], [-3, 4], [5, -4], [5, -3]]) g.set(x, y, 0, stone());
  for (let x = -4; x <= 17; x++) g.set(x, 1, -1, "railx");
  put([box(-64, -4, 0, 4, 4, 58, "log"), box(-64, 44, 0, 4, 4, 58, "log"), box(-64, -4, 58, 5, 52, 5, "log"), ...rock(20, 40), ...rock(-30, -40), ...rock(60, 50),
    box(-62, -34, 26, 2, 2, 8, "wood"), box(-34, -64, 26, 2, 2, 8, "wood"), box(54, -64, 26, 2, 2, 8, "wood")]);
  g.sun = false;
  g.torches = [[-62, -34, 34], [-34, -64, 34], [54, -64, 34]];
  g.lights = []; g.view = { x0: -8, x1: 8, y0: -9, y1: 5 };
  return g;
}

// ── From bricks to pictures ──
const built = new Map();
export function place(kind, u) {
  const id = `${kind}.${u}`;
  if (!built.has(id)) built.set(id, assemble({ island, cottage, lonely, mine }[kind](), u));
  return built.get(id);
}

function assemble(g, u) {
  const ground = g.list(), houses = (g.stations ?? []).map((s) => ({ ...s, list: move(HOUSES[s.id], s.x, s.y, 0) }));
  const trees = g.trees.map(([x, y, z, crown], i) => ({ kind: "tree", crown, x: x * B, y: y * B, z: z * B, phase: i * 1.7 }));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const b of ground) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + 16); y1 = Math.max(y1, b.y + 16); }
  const field = new Heights(x0, y0, x1 - x0, y1 - y0, g.sun);
  if (g.surprise) field.add(box(-8, -8, 0, 16, 16, 16, "violetblock"));
  for (const b of [...ground, ...g.models, ...g.sprigs.flatMap((s) => s.list), ...houses.flatMap((h) => h.list)]) field.add(b);
  for (const s of g.stations ?? []) { const [x, y, z] = LAMP[s.id] ?? [40, -2, 20]; field.add(box(s.x + x, s.y + y, z, 6, 6, 6)); }
  for (const i of trees) for (const b of PARTS.crown(i.crown)) field.add({ ...b, x: b.x + i.x + 8, y: b.y + i.y + 8, z: b.z + i.z + 13 });
  // Everything above the ground is a separate piece with its own box: a moving thing can go in front of one and behind another
  const piece = (list, more) => ({ list, hull: around(list), ...more });
  const pieces = arrange([
    ...ground.filter((b) => b.z >= 0).map((b) => piece([b], { own: "ground" })), ...g.models.map((b, i) => piece([b], { own: `model${i}` })), ...houses.flatMap((h) => h.list.map((b) => piece([b], { own: h.id, house: h.id }))),
    ...trees.map((i, n) => piece([box(i.x + 6, i.y + 6, i.z, 4, 4, 14, "log")], { own: `tree${n}` })), ...g.sprigs.map((s, n) => piece(s.list, { own: `sprig${n}`, sprig: s.id })),
  ]);
  const land = bake(ground.filter((b) => b.z < 0), u, { field, order: false }), props = pieces.length ? bake(pieces.flatMap((p) => p.list), u, { field, order: false }) : null;
  const m = { ...g, u, land, pieces, curtain: new Curtain(pieces), houses, trees, field, roofs: skyline(field), pool: g.water, waters: waters(g, ground, props, u, field), off: new Set(), grey: new Set() };
  m.back = unite(land, props);
  m.falls = [...g.water.keys()].map((k) => k.split(",").map(Number)).filter(([x, y]) => !(g.water.has(`${x},${y + 1}`) || g.get(x, y + 1, -1)) || !(g.water.has(`${x + 1},${y}`) || g.get(x + 1, y, -1)));
  return m;
}
function unite(a, b) {  // one picture on top of the other
  if (!b) return a;
  const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y), c = sheet(x + Math.max(a.c.width - a.x, b.c.width - b.x), y + Math.max(a.c.height - a.y, b.c.height - b.y)), g = c.getContext("2d");
  for (const i of [a, b]) g.drawImage(i.c, x - i.x, y - i.y);
  return { c, x, y };
}
// Water has four frames and lies over the finished picture, so everything that stands in front of it is cut out of the frames
function waters(g, ground, props, u, field) {
  const left = new Set(g.water.keys()), out = [];
  while (left.size) {
    const own = [left.values().next().value], near = new Set();
    left.delete(own[0]);
    for (let i = 0; i < own.length; i++) { const [x, y] = own[i].split(",").map(Number); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const n = `${x + a},${y + b}`; if (left.delete(n)) own.push(n); } }
    for (const k of own) { const [x, y] = k.split(",").map(Number); for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) near.add(`${x + a},${y + b}`); }
    const cover = ground.filter((b) => b.z === -16 && near.has(`${b.x / 16},${b.y / 16}`)).map((b) => ({ ...b, t: "hole" }));
    out.push([0, 1, 2, 3].map((f) => {
      const list = [...cover];
      for (const k of own) {
        const [x, y] = k.split(",").map(Number), open = (g.water.has(`${x},${y + 1}`) || g.get(x, y + 1, -1) ? 0 : 2) | (g.water.has(`${x + 1},${y}`) || g.get(x + 1, y, -1) ? 0 : 4);
        list.push({ ...box(x * B, y * B, -16, 16, 16, 13, `water${f}`, 1), order: x + y - 1 });
        if (open) list.push({ ...box(x * B, y * B, -83, 16, 16, 80, `fall${f}`, open), order: x + y - 1, rim: true });
      }
      const art = bake(list.sort((a, b) => a.order - b.order), u, { field, order: false }), q = art.c.getContext("2d");
      if (props) { q.globalCompositeOperation = "destination-out"; q.drawImage(props.c, art.x - props.x, art.y - props.y); }
      return art;
    }));
  }
  return out;
}
export function look(m, p) {  // the picture of one piece, made when it is needed for the first time
  const grey = m.grey.has(p.house);
  return grey ? p.grey ??= bake(p.list, m.u, { field: m.field, order: false, grey: true }) : p.art ??= bake(p.list, m.u, { field: m.field, order: false });
}
// A flower was knocked down or a station became grey: paint this part of the ready picture again. off – pieces that are not there now
export function repaint(m, changed) {
  if (!changed.length) return;
  const { u, back } = m, g = back.c.getContext("2d"), hits = (a, b) => a.p0 < b.p1 && b.p0 < a.p1 && a.x0 + a.y0 - 2 * a.z1 < b.x1 + b.y1 - 2 * b.z0 && b.x0 + b.y0 - 2 * b.z1 < a.x1 + a.y1 - 2 * a.z0;
  for (const { hull: h } of changed) {
    g.save();
    g.beginPath(); g.rect(back.x + h.p0 * u, back.y + (h.x0 + h.y0) * u / 2 - h.z1 * u, (h.p1 - h.p0) * u, (h.x1 + h.y1 - h.x0 - h.y0) * u / 2 + (h.z1 - h.z0) * u); g.clip();
    g.clearRect(0, 0, back.c.width, back.c.height);
    g.drawImage(m.land.c, back.x - m.land.x, back.y - m.land.y);
    for (const p of m.pieces) if (!m.off.has(p.sprig) && hits(p.hull, h)) { const art = look(m, p); g.drawImage(art.c, back.x - art.x, back.y - art.y); }
    g.restore();
  }
}
// The upper edge of the island on the screen: for each column of four points, how high its tallest thing rises
function skyline(field) {
  const from = field.x - field.y - field.h, top = new Int16Array(((field.w + field.h) >> 2) + 1).fill(999);
  for (let j = 0; j < field.h; j++) for (let i = 0; i < field.w; i++) {
    const z = field.map[j * field.w + i];
    if (z < -100) continue;
    const x = i + field.x, y = j + field.y, k = (x - y - from) >> 2, up = ((x + y) >> 1) - z;
    if (up < top[k]) top[k] = up;
  }
  return { from, top };
}
