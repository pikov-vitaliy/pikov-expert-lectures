// Nine stations: what they are built of and how they work. A station takes 48×48 points, its origin is the far corner.
// On the screen x goes right and down, y goes left and down. The rails pass the near corner.
"use strict";
import { box } from "./world-blocks.js";

export const ORDER = ["unpack", "build", "targets", "harness", "samples", "trial", "review", "kit", "folder"];
const SAMPLE = ["red", "yellow", "blue", "green", "violet", "ochre", "teal", "pink", "lime"];

const TAU = Math.PI * 2;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = (v) => { v = clamp(v); return v * v * (3 - 2 * v); };
// A spring without swinging: a new place and a new speed. When the goal changes on the way, the movement goes on from the speed it has. soft – seconds to follow, most – the highest speed
export function glide(at, speed, to, soft, dt, most = Infinity) {
  const w = 2 / soft, x = w * dt, fall = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), far = clamp(at - to, -most * soft, most * soft), q = (speed + w * far) * dt;
  return [at - far + (far + q) * fall, (speed - w * q) * fall];
}
const wave = (t, speed, shift = 0) => Math.sin(t * speed * TAU + shift);
const hop = (a, b, k, up) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k + Math.sin(k * Math.PI) * up];

// ── Moving parts: a name and its bricks. What follows a colon is a variant ──
const edges = () => {  // twelve slats of a 16×16×16 frame in the order of assembly
  const e = [];
  for (const [x, y] of [[0, 0], [14, 0], [0, 14], [14, 14]]) e.push(box(x, y, 0, 2, 2, 16, "yellow"));
  const low = [box(2, 0, 0, 12, 2, 2, "yellow"), box(0, 2, 0, 2, 12, 2, "yellow"), box(2, 14, 0, 12, 2, 2, "yellow"), box(14, 2, 0, 2, 12, 2, "yellow")];
  return [...low, ...e, ...low.map((b) => ({ ...b, z: 14 }))];
};
export const PARTS = {
  cube: (c, s) => [box(0, 0, 0, +s, +s, +s, c)],
  slab: (c, dx, dy, dz) => [box(0, 0, 0, +dx, +dy, +dz, c)],
  block: (t) => [box(0, 0, 0, 16, 16, 16, t)],
  parcel: () => [box(0, 0, 0, 12, 12, 12, "p12")],
  parcelbig: () => [box(0, 0, 0, 16, 16, 14, "box")],
  parcelopen: () => [box(0, 0, 0, 16, 16, 12, "boxopen"), box(-3, 1, 11, 3, 14, 1, "wood"), box(16, 1, 11, 6, 14, 1, "wood"), box(1, -3, 11, 14, 3, 1, "wood"), box(1, 16, 11, 14, 6, 1, "wood")],
  cart: () => [box(1, 1, 0, 3, 3, 3, "black"), box(12, 1, 0, 3, 3, 3, "black"), box(1, 12, 0, 3, 3, 3, "black"), box(12, 12, 0, 3, 3, 3, "black"), box(0, 0, 3, 16, 16, 3, "plate"),
    box(0, 0, 6, 16, 2, 5, "iron"), box(0, 2, 6, 2, 12, 5, "iron")],
  cartfront: () => [box(0, 14, 6, 16, 2, 5, "iron"), box(14, 0, 6, 2, 14, 5, "iron")],
  lamp: (c) => [box(0, 0, 0, 6, 6, 6, c), box(1, 1, 6, 4, 4, 1, "dark")],
  fire: (f) => [box(0, 0, 0, 10, 1, 6, `fire${f}`, 2)],
  flame: (f) => [[box(0, 0, 0, 3, 3, 3, "flame"), box(1, 1, 3, 1, 1, 2, "yellow")], [box(0, 0, 0, 3, 3, 4, "flame"), box(1, 0, 4, 1, 1, 1, "yellow")], [box(0, 0, 0, 3, 3, 3, "yellow"), box(0, 1, 3, 1, 1, 2, "flame")]][+f],
  ingot: (n) => [box(0, 0, 0, 8, 8, 7, "grey"), ...[0, 1, 2].slice(0, +n).map((i) => box(1 + i * 2, 8, 3, 1, 1, 2, "ok")), ...[0, 1, 2].slice(0, +n).map((i) => box(8, 1 + i * 2, 3, 1, 1, 2, "ok"))],
  scope: () => [box(0, 0, 0, 6, 5, 5, "yellow"), box(6, 0, 0, 12, 5, 5, "blue"), box(18, -1, -1, 3, 7, 7, "yellow"), box(-3, 1, 1, 3, 3, 3, "dark")],
  aim: () => [box(0, 0, 0, 16, 1, 16, "target", 2)],
  frame: (n) => [...edges().slice(0, +n), box(4, 4, 4, 8, 8, 8, "violet")],
  frameonly: () => edges(),
  beam: () => [box(0, 0, 0, 12, 2, 2, "yellow")],
  hammer: (p) => (+p ? [box(0, 0, 0, 8, 4, 4, "iron"), box(3, 1, 4, 2, 2, 10, "wood")] : [box(0, 0, 7, 4, 4, 8, "iron"), box(4, 1, 10, 10, 2, 2, "wood")]),
  plant: (h, c, s) => [...(+h ? [box(3, 3, 0, 2, 2, +h, "forest"), box(0, 3, 1, 3, 2, 1, "lime"), box(5, 3, 2, 3, 2, 1, "lime")] : []), ...(+s ? [box(4 - (s >> 1), 4 - (s >> 1), +h, +s, +s, +s, c)] : [])],
  raincloud: () => [box(0, 0, 0, 26, 14, 6, "smoke"), box(5, 2, 6, 14, 10, 5, "snow"), box(-5, 3, 1, 5, 8, 4, "smoke"), box(26, 3, 1, 4, 8, 3, "smoke")],
  drop: () => [box(0, 0, 0, 1, 1, 3, "blue")],
  shot: (c) => [box(0, 0, 0, 5, 5, 5, c)],
  crack: (n) => [box(0, 0, 0, 16, 16, 16, `crack${n}`)],
  quill: () => [box(0, 0, 0, 1, 1, 3, "black"), box(0, 0, 3, 2, 2, 4, "sky"), box(1, 0, 6, 3, 2, 6, "white"), box(3, 0, 11, 2, 1, 4, "white")],
  stamp: () => [box(0, 0, 0, 7, 7, 3, "forest"), box(2, 2, 3, 3, 3, 5, "yellow"), box(1, 1, 8, 5, 5, 2, "yellow")],
  seal: () => [box(0, 0, 0, 6, 6, 1, "ok")],
  arm: () => [box(0, 0, 0, 44, 4, 4, "hazard")],
  magnet: () => [box(0, 0, 0, 6, 6, 2, "red"), box(2, 2, 2, 2, 2, 2, "iron")],
  chestbase: () => [box(0, 0, 0, 26, 20, 13, "chest")],
  chestlid: () => [box(0, 0, 0, 26, 20, 7, "chest")],
  chestin: () => [box(0, 0, 0, 26, 20, 13, "chest"), box(2, 2, 13, 22, 16, 1, "warn")],
  lidback: () => [box(0, 0, 0, 26, 5, 18, "chest")],
  smallchest: () => [box(0, 0, 0, 13, 10, 6, "forest"), box(0, 0, 6, 13, 10, 1, "yellow"), box(0, 0, 7, 13, 10, 4, "forest"), box(5, 10, 4, 3, 1, 4, "yellow")],
  crown: (kind) => ({
    leaf: [box(-11, -11, 0, 22, 22, 9, "leaf"), box(-7, -7, 9, 14, 14, 7, "leaf"), box(-3, -3, 16, 7, 7, 4, "leaf")],
    pine: [box(-10, -10, 0, 20, 20, 6, "pine"), box(-7, -7, 6, 14, 14, 7, "pine"), box(-5, -5, 13, 10, 10, 6, "pine"), box(-2, -2, 19, 4, 4, 6, "pine")],
    gold: [box(-10, -10, 0, 20, 20, 10, "gold"), box(-6, -6, 10, 12, 12, 7, "gold")],
    pink: [box(-11, -10, 0, 22, 20, 8, "pink"), box(-6, -7, 8, 13, 14, 6, "pink")],
  })[kind],
  bird: (f) => [box(0, 0, 0, 4, 3, 3, "white"), box(4, 1, 1, 1, 1, 1, "ochre"), box(1, -4, 1 + (+f ? 2 : -1), 3, 4, 1, "navy"), box(1, 3, 1 + (+f ? 2 : -1), 3, 4, 1, "navy")],
  // The bug: a plum back with yellow specks, big eyes. dir: 0 walks right and down, 1 left and down, 2 and 3 show the back
  bug: (dir, step, shut) => {
    const s = +step, eye = +shut ? "plum" : "white", list = [
      box(2, 1, 2, 9, 8, 6, "plum"), box(4, 0, 3, 5, 10, 4, "plum"), box(3, 2, 8, 2, 2, 1, "yellow"), box(7, 6, 8, 2, 2, 1, "yellow"), box(7, 1, 8, 1, 1, 1, "yellow"), box(4, 9, 5, 2, 2, 1, "yellow"),
      box(11, 2, 2, 5, 6, 5, "pink"), box(16, 2, 4, 1, 2, 3, eye), box(16, 6, 4, 1, 2, 3, eye), ...(+shut ? [] : [box(17, 3, 4, 1, 1, 2, "black"), box(17, 6, 4, 1, 1, 2, "black")]),
      box(13, 2, 7, 1, 1, 3, "black"), box(13, 7, 7, 1, 1, 3, "black"), box(13, 1, 10, 2, 2, 2, "yellow"), box(13, 6, 10, 2, 2, 2, "yellow"),
      box(3 + s, 10, 0, 1, 1, 3, "black"), box(7 - s, 10, 0, 1, 1, 3, "black"), box(10 + s, 9, 0, 1, 1, 3, "black"), box(3 - s, -1, 0, 1, 1, 3, "black"), box(9 + s, -1, 0, 1, 1, 3, "black")];
    const turn = [(b) => b, (b) => ({ ...b, x: b.y, y: b.x, dx: b.dy, dy: b.dx }), (b) => ({ ...b, x: 18 - b.x - b.dx }), (b) => ({ ...b, x: b.y, y: 18 - b.x - b.dx, dx: b.dy, dy: b.dx })][+dir];
    return list.map(turn);
  },
  winleft: () => [box(0, 0, 0, 16, 1, 16, "windowon", 2)],
  winright: () => [box(0, 0, 0, 1, 16, 16, "windowon", 4)],
  readyframe: () => [box(0, 0, 0, 10, 10, 2, "yellow"), box(0, 0, 2, 2, 2, 6, "yellow"), box(8, 0, 2, 2, 2, 6, "yellow"), box(2, 2, 2, 6, 6, 6, "violet"), box(0, 8, 2, 2, 2, 6, "yellow"), box(8, 8, 2, 2, 2, 6, "yellow"), box(0, 0, 8, 10, 2, 2, "yellow"), box(0, 2, 8, 2, 6, 2, "yellow"), box(8, 2, 8, 2, 6, 2, "yellow"), box(0, 8, 8, 10, 2, 2, "yellow")],
  shade: () => [box(1, 1, 0, 11, 11, 1, "black", 1)],
  skin: (t, only) => [box(0, 0, 0, 16, 16, 16, t, +only)],
  mini: (t) => [box(0, 0, 0, 8, 8, 8, t)],
  gem: (c) => [box(1, 1, 0, 4, 4, 2, c), box(0, 0, 2, 6, 6, 3, c), box(1, 1, 5, 4, 4, 1, c), box(1, 4, 5, 1, 1, 1, "white")],
  bugeyes: () => [box(0, 0, 0, 2, 1, 3, "white"), box(5, 0, 0, 2, 1, 3, "white"), box(1, 1, 0, 1, 1, 2, "black"), box(5, 1, 0, 1, 1, 2, "black")],
  puff: (s) => [box(0, 0, 0, +s, +s, +s, "smoke")],
  soot: (s) => [box(0, 0, 0, +s, +s, +s, "soot")],
};

const post = (x, y, z, h, t = "log", s = 4) => box(x, y, z, s, s, h, t);
const lampPost = [box(42, 0, 0, 2, 2, 20, "dark"), box(40, -2, 19, 6, 6, 1, "dark")];

// ── Buildings: what does not move ──
export const HOUSES = {
  unpack: [
    box(0, 0, 0, 48, 48, 2, "planks"), box(0, 0, 2, 48, 4, 30, "planks"), box(0, 4, 2, 4, 44, 30, "planks"),
    post(-1, -1, 0, 36), post(44, -1, 0, 32), post(-1, 44, 0, 32),
    box(4, 20, 14, 8, 26, 2, "dark"), box(20, 4, 14, 22, 8, 2, "dark"),
    box(4, 22, 16, 8, 8, 8, "crate"), box(4, 34, 16, 7, 7, 7, "teal"), box(24, 4, 16, 8, 8, 8, "crate"), box(35, 4, 16, 6, 6, 6, "red"),
    box(5, 30, 2, 11, 11, 11, "crate"), box(30, 5, 2, 11, 9, 11, "crate"),
    box(-4, -4, 32, 54, 18, 4, "roofgreen"), box(-4, 14, 32, 18, 36, 4, "roofgreen"), box(-4, -4, 36, 52, 12, 4, "roofgreen"), box(-4, 8, 36, 12, 40, 4, "roofgreen"), box(-4, -4, 40, 50, 6, 4, "roofgreen"), box(-4, 2, 40, 6, 44, 4, "roofgreen"),
  ],
  build: [
    box(0, 0, 0, 48, 48, 2, "masonry"), box(2, 2, 2, 26, 22, 26, "brick"), box(1, 1, 28, 28, 24, 3, "plate"), box(6, 5, 31, 12, 12, 26, "brick"), box(5, 4, 57, 14, 14, 3, "plate"),
    box(8, 24, 3, 16, 2, 16, "oven"), box(6, 26, 2, 20, 6, 1, "cobble"),
    box(32, 2, 2, 12, 44, 8, "belt"),
    ...[8, 21, 34].flatMap((y) => [box(30, y, 2, 2, 3, 22, "iron"), box(44, y, 2, 2, 3, 22, "iron"), box(30, y, 24, 16, 3, 2, "iron")]),
    box(4, 36, 2, 9, 9, 6, "dark"), box(5, 37, 8, 7, 7, 6, "orered"),
  ],
  targets: [
    box(0, 0, 0, 48, 48, 2, "gravel"),
    ...[[2, 20], [18, 20], [2, 36], [18, 36]].map(([x, y]) => post(x, y, 2, 50)), box(2, 20, 16, 20, 20, 2, "dark"), box(2, 20, 32, 20, 20, 2, "dark"), box(4, 38, 2, 14, 1, 14, "blueplank"),
    box(-2, 16, 50, 28, 28, 4, "planks"), box(-2, 16, 54, 28, 2, 7, "blueplank"), box(-2, 18, 54, 2, 26, 7, "blueplank"),
    post(-2, 16, 54, 32, "log", 3), post(23, 16, 54, 32, "log", 3), post(-2, 41, 54, 32, "log", 3), box(-5, 13, 86, 34, 34, 4, "roofblue"), box(1, 19, 90, 22, 22, 4, "roofblue"), box(7, 25, 94, 10, 10, 4, "roofblue"),
    box(16, 0, 2, 16, 16, 16, "oregreen"), box(32, 0, 2, 16, 16, 16, "oreblue"), box(16, 0, 18, 16, 16, 16, "oregold"), box(32, 0, 18, 16, 16, 16, "orered"), box(20, 2, 34, 12, 12, 8, "stone"), box(36, 18, 2, 9, 9, 7, "cobble"),
  ],
  harness: [
    box(0, 0, 0, 48, 48, 2, "planks"), box(0, 0, 2, 3, 46, 30, "blueplank"), box(3, 7, 9, 1, 16, 16, "tools"), box(3, 26, 9, 1, 16, 16, "tools"), box(3, 0, 2, 45, 3, 14, "blueplank"),
    post(0, -1, 2, 42), post(44, -1, 2, 42), post(0, 44, 2, 34), box(-3, -7, 44, 54, 16, 3, "stripe"), box(-3, 9, 40, 54, 3, 6, "stripe"),
    box(10, 14, 2, 16, 16, 16, "bench"), box(26, 14, 2, 16, 16, 16, "bench"), box(8, 38, 2, 14, 7, 5, "crate"), box(10, 40, 7, 12, 2, 2, "yellow"), box(9, 42, 7, 12, 2, 2, "yellow"),
  ],
  samples: [
    box(0, 0, 0, 48, 48, 2, "dark"), ...[3, 15, 27].map((y) => box(5, y, 2, 40, 10, 3, "soil")), box(5, 13, 2, 40, 2, 1, "water0"), box(5, 25, 2, 40, 2, 1, "water0"),
    box(0, 0, 2, 48, 2, 30, "glass"), box(0, 2, 2, 2, 46, 30, "glass"), box(0, 0, 32, 48, 3, 3, "white"), box(0, 3, 32, 3, 45, 3, "white"), box(0, 0, 2, 3, 3, 30, "white"), box(45, 0, 2, 3, 3, 30, "white"), box(0, 45, 2, 3, 3, 30, "white"),
    box(22, 0, 2, 2, 2, 30, "white"), box(0, 22, 2, 2, 2, 30, "white"), box(0, 0, 35, 48, 10, 2, "glass"), box(-2, -2, 35, 52, 4, 4, "roofblue"), box(-2, 2, 35, 4, 48, 4, "roofblue"),
  ],
  trial: [
    box(0, 0, 0, 48, 48, 2, "sand"), box(0, 0, 2, 48, 4, 16, "hazard"), box(0, 4, 2, 4, 44, 16, "hazard"), post(-1, -1, 0, 42), post(44, -1, 0, 42), post(-1, 44, 0, 22),
    box(-4, -4, 42, 56, 8, 6, "roofochre"), box(-2, -3, 48, 52, 5, 4, "roofochre"), box(4, 16, 4, 1, 14, 14, "board"),
    box(22, 5, 2, 20, 20, 3, "masonry"),
    box(25, 36, 2, 14, 12, 4, "dark"), box(27, 37, 6, 10, 10, 8, "plate"), box(29, 32, 8, 6, 6, 6, "black"), box(28, 30, 7, 8, 3, 8, "iron"),
    box(8, 34, 2, 10, 10, 8, "crate"), box(10, 36, 10, 5, 5, 5, "teal"),
  ],
  review: [
    box(0, 0, 0, 48, 48, 2, "masonry"), box(3, 2, 2, 26, 26, 44, "bluestone"), box(1, 0, 44, 30, 30, 4, "masonry"), box(1, 0, 2, 30, 30, 4, "masonry"),
    box(8, 28, 6, 14, 1, 15, "door"), box(8, 28, 25, 16, 1, 16, "windowoff"), box(29, 7, 25, 1, 16, 16, "windowoff"), box(6, 28, 41, 20, 2, 2, "white"), box(6, 28, 23, 20, 3, 2, "white"),
    box(-1, -2, 48, 34, 34, 5, "roofblue"), box(3, 2, 53, 26, 26, 6, "roofblue"), box(7, 6, 59, 18, 18, 7, "roofblue"), box(11, 10, 66, 10, 10, 8, "roofblue"), box(15, 14, 74, 2, 2, 8, "yellow"), box(14, 13, 80, 4, 4, 4, "yellow"),
    box(33, 30, 2, 5, 5, 9, "log"), box(27, 25, 11, 18, 15, 3, "dark"), box(28, 26, 14, 16, 12, 2, "book"),
    box(34, 5, 2, 8, 8, 4, "navy"), box(35, 6, 6, 8, 7, 3, "red"), box(34, 5, 9, 7, 8, 3, "green"),
  ],
  kit: [
    box(0, 0, 0, 48, 48, 2, "plate"), post(1, 1, 2, 48, "hazard", 5), post(1, 42, 2, 48, "hazard", 5), box(1, 1, 50, 5, 46, 5, "roofochre"), box(-1, -1, 55, 9, 9, 5, "roofochre"), box(-1, 40, 55, 9, 9, 5, "roofochre"),
    box(11, 11, 2, 32, 32, 9, "roofochre"), box(10, 10, 11, 34, 34, 2, "wood"), ...[0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => box(12 + i * 10, 12 + j * 10, 13, 9, 9, 1, "cream"))),
    box(10, 0, 2, 36, 8, 10, "crate"), box(12, 1, 12, 6, 6, 6, "green"), box(22, 1, 12, 6, 6, 6, "blue"), box(32, 1, 12, 6, 6, 6, "yellow"),
  ],
  folder: [
    box(0, 0, 0, 48, 48, 4, "masonry"), box(6, 6, 4, 36, 36, 4, "bluestone"), box(8, 10, 8, 32, 28, 3, "yellow"),
    ...[[0, 0], [42, 0], [0, 42]].flatMap(([x, y]) => [box(x, y, 4, 6, 6, 26, "masonry"), box(x - 1, y - 1, 30, 8, 8, 3, "yellow")]), box(42, 42, 4, 6, 6, 5, "masonry"), box(41, 41, 9, 8, 8, 2, "yellow"),
  ],
};
export const LAMP = { samples: [46, -4, 20], folder: [46, -4, 20], trial: [50, -2, 20], harness: [50, -2, 20], targets: [37, 20, 9] };  // where the usual place is taken. In the third one the lamp stands on the stones
for (const id of ORDER) if (id !== "targets") { const [x, y] = LAMP[id] ?? [40, -2]; HOUSES[id].push(...lampPost.map((b) => ({ ...b, x: b.x + x - 40, y: b.y + y + 2 }))); }

// ── Work of the stations. s: { on – works (0…1), age – seconds in this state, state } ──
const LAND = [[34, 33], [21, 38], [37, 40], [4, 10], [20, 5]];
const work = {
  unpack(g, s) {
    if (s.state === "ahead" || s.state === "skipped") return;
    const loop = s.state === "now" ? (s.on ? s.age % 5 : 0) : 9, open = loop > 0.7, shake = !open && s.on ? wave(s.age, 9) : 0;
    const put = (i) => {
      const k = clamp((loop - 0.9 - i * 0.55) / 0.7);
      if (k <= 0) return;
      const at = hop([20, 20, 12], [LAND[i][0], LAND[i][1], 2], k, 20);
      g.s(`cube:${SAMPLE[i]}:7`, ...at);
    };
    put(3); put(4);
    g.s(open ? "parcelopen" : "parcelbig", 15 + shake, 15, 2);
    for (const i of [0, 1, 2]) put(i);
    if (open && s.on && loop < 3.4 && g.chance(16)) g.crumb([23, 23, 14], ["yellow", "cream", "wood"], 14, 26);
    if (s.on) g.light(23, 23, 20, 34, "#ffe2a0", 0.7 * s.on);
  },
  build(g, s) {
    const hot = s.on, f = Math.floor(s.age * 9) % 4;
    if (hot > 0.05) {
      g.s(`fire:${f}`, 11, 26, 9);
      g.light(16, 32, 10, 46 + 5 * wave(s.age, 3), "#ff9a3c", hot, true);
      if (g.chance(7)) g.puff([10, 9, 60], "puff", 5);
      if (g.chance(9)) g.spark([16, 28, 12], ["#ffc648", "#ff8f2e"], 16);
    }
    const done = s.state === "done";
    for (let i = 0; i < 3; i++) {
      const y = done ? 6 + i * 12 : s.on ? (s.age * 9 + i * 14.7) % 44 - 2 : -9;
      if (y < -4 || y > 38) continue;
      const passed = done ? 3 : [10, 23, 34].filter((v) => y > v - 3).length;
      g.s(`ingot:${passed}`, 34, y, 10);
    }
    [8, 21, 34].forEach((y, i) => {
      const blink = done || (s.on && Math.floor(s.age * 5 - i * 1.3) % 3 === 0);
      g.s(`cube:${blink ? "ok" : "off"}:4`, 36, y, 26);
      if (blink) g.light(38, y + 2, 28, 15, "#3fe08f", 0.9);
    });
  },
  targets(g, s) {
    g.dig.ore();
    const spot = [[16, 18], [32, 2], [32, 18], [16, 2]], n = Math.floor(s.age / 1.1), k = ease((s.age % 1.1) / 0.45);
    g.s("scope", 19, 20 + wave(s.age, 0.35) * 2 * s.on, 60);
    if (s.state === "done") { g.s("aim", 16, 16, 18); g.s("cube:ok:4", 22, 17, 24); g.light(24, 20, 26, 22, "#ffe08a", 0.8); return; }
    if (!s.on) return;
    const a = spot[(n + 3) % 4], b = spot[n % 4], x = a[0] + (b[0] - a[0]) * k, z = a[1] + (b[1] - a[1]) * k;
    for (let i = 0; i < 9; i++) {
      const q = ((i + s.age * 5) % 9) / 9;
      g.s("cube:yellow:2", 40 + (x + 8 - 40) * q, 22 + (17 - 22) * q, 61 + (z + 8 - 61) * q, 0.9);
    }
    g.s("aim", x, 16, z);
    g.light(x + 8, 22, z + 8, 24, "#fff0b0", s.on);
    g.light(24, 30, 62, 26, "#ffd98a", 0.6 * s.on);
    if (k === 1 && g.chance(8)) g.crumb([x + 8, 17, z + 8], ["grey", "yellow"], 8, 10);
  },
  harness(g, s) {
    if (s.state === "done") { g.s("frame:12", 18, 14, 20 + wave(s.age, 0.3)); return; }
    if (!s.on) return;
    const beat = s.age / 0.55, step = Math.floor(beat) % 17, n = Math.min(12, step), k = beat % 1;
    g.s(`frame:${n}`, 18, 14, 18 + (n === 12 ? Math.abs(wave(s.age, 0.9)) * 5 : 0));
    if (n < 12) {
      const at = hop([6, 34, 22], [20, 20, 30], ease(k), 14);
      g.s("beam", ...at);
      g.s(`hammer:${k > 0.75 ? 1 : 0}`, 32, 24, 19 + (k > 0.75 ? 0 : 4));
      if (k > 0.85 && g.chance(30)) g.spark([32, 24, 22], ["#fff0b0", "#ffd36b"], 22);
    } else if (g.chance(20)) g.spark([26, 22, 30], ["#ffd36b", "#fff6dc"], 20);
    g.light(26, 24, 34, 40, "#ffd98a", 0.9 * s.on);
  },
  samples(g, s) {
    const done = s.state === "done";
    for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) {
      const c = SAMPLE[j * 3 + i], q = done ? 1 : s.on ? clamp(((s.age * 0.22 + ((i * 5 + j * 7) % 9) / 9) % 1) * 1.25) : 0;
      const h = done ? 5 : Math.round(clamp(q / 0.45) * 5), size = done ? 8 : Math.round(clamp((q - 0.4) / 0.5) * 8);
      if (!s.on && !done) { g.s("plant:2:lime:0", 8 + i * 14, 4 + j * 12, 5); continue; }
      const jump = q >= 1 && !done ? Math.abs(wave(s.age, 1.4)) * 3 : 0;
      if (h) g.s(`plant:${h}:${c}:${size}`, 8 + i * 14, 4 + j * 12, 5 + jump);
    }
    if (s.on > 0.05) {
      const x = 10 + wave(s.age, 0.11) * 8;
      for (let i = 0; i < 12; i++) {
        const z = 46 - ((s.age * 46 + i * 17) % 42);
        g.s("drop", x + (i * 7) % 26, 12 + (i * 11) % 28, z, 0.85);
      }
      g.s("raincloud", x, 18, 48 + wave(s.age, 0.4), Math.min(1, s.on * 1.2));
      g.light(24, 24, 14, 40, "#cfe9ff", 0.6 * s.on);
    }
  },
  trial(g, s) {
    const beat = s.age / 0.24, hit = s.on > 0.5 && beat % 1 < 0.35, d = hit ? 1 : 0, done = s.state === "done";
    g.s("block:violetblock", 24, 6 - d, 5);
    const crack = s.on ? Math.min(4, Math.floor((s.age % 7) / 1.3)) : done ? 1 : 0;
    if (crack) g.s(`crack:${crack}`, 24, 6 - d, 5);
    if (s.on > 0.5) {
      for (let i = 0; i < 2; i++) {
        const k = (beat + i) % 2 / 2, y = 30 - k * 9;
        if (y > 21) g.s(`shot:${SAMPLE[(Math.floor(beat / 2 + i / 2) * 2 + i) % 9]}`, 29 + ((Math.floor(beat) * 3) % 5) - 2, y, 9 + ((Math.floor(beat) * 5) % 4));
      }
      if (hit && g.chance(34)) g.crumb([32, 23, 14], ["violet", "violet", ...SAMPLE], 20, 24, [0, 18]);
      if (hit) g.light(32, 25, 13, 24, "#ffe9b0", 0.9);
      if (g.chance(5)) g.puff([32, 31, 14], "puff", 3);
    }
    if (done) g.s("cube:ok:4", 30, 12, 21);
    if (s.on) g.light(30, 30, 24, 46, "#ffc67a", 0.7 * s.on);
  },
  review(g, s) {
    const day = s.age % 4.2, on = s.on > 0.4, done = s.state === "done";
    if (on || (g.night > 0.55 && g.active() < 0)) { g.s("winleft", 8, 28, 25); g.s("winright", 29, 7, 25); g.light(18, 34, 32, 34, "#ffce6a", 0.8); }
    if (done) { g.s("seal", 37, 31, 16); g.s("quill", 30, 28, 16); return; }
    if (!on) { g.s("quill", 41, 27, 16); return; }
    if (day < 2.9) {
      const line = Math.floor(day / 0.6), k = (day / 0.6) % 1;
      for (let i = 0; i < line; i++) g.s("slab:navy:6:1:1", 29, 28 + i * 2, 15.5);
      g.s("quill", 30 + k * 11, 27 + line * 2, 17 + Math.abs(wave(s.age, 5)));
    } else {
      const k = clamp((day - 2.9) / 0.35), up = day > 3.5 ? (day - 3.5) * 30 : 0;
      if (day > 3.2) g.s("seal", 36, 30, 16);
      g.s("stamp", 35, 29, 16 + (1 - k) * 18 + up, clamp(1.6 - up / 14));
      if (day > 3.2 && day < 3.35 && g.chance(80)) g.spark([39, 33, 17], ["#3fe08f", "#ffd36b"], 20);
      if (day > 3.2 && day < 3.6) g.light(39, 33, 20, 34, "#8effc4", 1);
    }
    if (g.chance(5)) g.rise([20 + Math.random() * 20, 30, 20], ["#7cc0f2", "#bfe2fa", "#ffd36b"]);
    g.light(36, 32, 22, 36, "#cfe4ff", 0.8 * s.on);
  },
  kit(g, s) {
    const done = s.state === "done", beat = s.on ? s.age / 0.85 : 0, step = Math.floor(beat) % 11, k = beat % 1, full = done ? 9 : s.on ? Math.min(9, step) : 0;
    const at = (i) => [13 + (i % 3) * 10, 13 + Math.floor(i / 3) * 10];
    for (let i = 0; i < full; i++) g.s(`cube:${SAMPLE[i]}:7`, ...at(i), 14 + (step >= 9 && s.on ? Math.abs(wave(s.age, 1.2, i)) * 4 : 0));
    const next = at(Math.min(8, step)), last = at(Math.max(0, Math.min(8, step - 1))), move = ease(k / 0.45), busy = s.on && step < 9;
    const x = busy ? last[0] + (next[0] - last[0]) * move : 13, y = busy ? last[1] + (next[1] - last[1]) * move : 13, low = busy ? ease((k - 0.45) / 0.3) * (k < 0.8 ? 1 : 1 - ease((k - 0.8) / 0.2)) : 0;
    const z = 40 - low * 18;
    if (busy && k < 0.8) g.s(`cube:${SAMPLE[step]}:7`, x, y, z - 8);
    g.s("magnet", x, y, z);
    for (let q = z + 4; q < 55; q += 4) g.s("slab:dark:2:2:4", x + 2, y + 2, q);
    g.s("arm", 2, y + 1, 55);
    if (s.on) g.light(28, 28, 30, 44, "#ffcf8a", 0.8 * s.on);
    if (s.on && step >= 9 && g.chance(24)) g.spark([28, 28, 22], ["#ffd36b", "#3fe08f"], 26);
    if (done) g.light(28, 28, 20, 26, "#9affc9", 0.5);
  },
  folder(g, s) {
    const open = s.open ?? 0, near = s.tremble ?? 0, busy = s.on > 0.4, shake = near ? wave(s.age, 8) * (1 + near) : busy && s.age % 1.6 < 0.5 ? wave(s.age, 5) : 0;  // near – about to open: it trembles and light comes through the gaps
    if (open > 0.5) {
      g.s("lidback", 11, 9, 20 + (open - 0.5) * 6);
      g.s("chestin", 11 + shake, 14, 11);
    } else {
      g.s("chestbase", 11 + shake, 14, 11);
      const lift = Math.round(open * 12) + (near ? 1 + Math.round(near * 3 * Math.abs(wave(s.age, 3))) : busy && s.age % 1.6 < 0.5 ? 2 : 0);
      if (lift) g.s(`slab:warn:24:18:${lift + 1}`, 12 + shake, 15, 23);
      g.s("chestlid", 11 + shake, 14, 24 + lift);
      if (near) g.light(24, 24, 26, 30 + 60 * near, "#ffd36b", near, true);
      if (s.scroll) g.s("scroll", 15, 21, 31);  // no kits: the folder has only the report
    }
    const fire = Math.floor(g.t * 7);
    if (busy || open || near || g.night > 0.4) [[1, 1], [43, 1], [1, 43]].forEach(([x, y], i) => { g.s(`flame:${(fire + i) % 3}`, x + 1, y + 1, 33); g.light(x + 2, y + 2, 36, 26, "#ffb14d", 0.9); });
    if (busy) {
      const k = (s.age % 1.6) / 1.1;
      if (k < 1) g.s(`cube:${SAMPLE[Math.floor(s.age / 1.6) % 9]}:7`, ...hop([44, 44, 12], [20, 20, 33], k, 22), clamp((1 - k) * 6));
      g.light(24, 26, 26, 40, "#ffd36b", 0.8);
    }
  },
};

export function live(id, g, s) {
  work[id](g, s);
  if (s.state === "now") { g.light(30, 30, 10, 96, "#ffcb80", 0.95); g.light(50, 50, 6, 60, "#ffd9a0", 0.7); }  // at night the brightest place is where the work goes on
  else if (s.state === "done") g.light(24, 34, 8, 46, "#8effc4", 0.3);
  const [x, y, z] = LAMP[id] ?? [40, -2, 20], c = s.state === "now" ? (!s.wait && Math.floor(g.t * 2.5) % 2 ? "warn" : "ochre") : s.state === "done" ? "ok" : s.state === "failed" ? "bad" : "off";
  g.s(`lamp:${c}`, x, y, z);
  if (c !== "off") g.light(x + 3, y + 3, z + 3, c === "ochre" ? 16 : 22, { warn: "#ffb52e", ochre: "#d98a2b", ok: "#3fe08f", bad: "#ff5a4d" }[c], 1, true);
  if (s.state === "failed") {
    if (g.chance(9)) g.puff([32 + Math.random() * 10, 32 + Math.random() * 10, 14], "soot", 6);
    if (g.chance(2)) g.spark([38, 38, 16], ["#ff5a4d", "#ffb52e"], 14);
    g.light(24, 26, 16, 30, "#ff5a4d", 0.45 + 0.25 * wave(g.t, 0.8));
  }
}
