// Blocks of the world: 16×16 textures drawn by code and bricks baked into ready pictures. There is no foreign artwork here.
// The unit of length is one texture point, a block has 16. On the screen x goes right and down, y goes left and down, z goes up.
"use strict";
import { around, arrange, hull } from "./world-order.js";

const N = 16;
const TEX = new Map();  // name: 256 colours, 0 is transparent

const rgb = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
export const pack = (r, g, b) => (255 << 24 | Math.min(255, b) << 16 | Math.min(255, g) << 8 | Math.min(255, r)) >>> 0;
const ink = (s) => pack(...rgb(s));
export const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
export const css = (c, a = 1) => `rgba(${c.map((v) => Math.round(v)).join(",")},${a})`;
export { rgb };

export function dice(seed) {  // random numbers from a seed: everybody gets the same world
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ── Textures ──
function paint(name, seed, at) {
  const r = dice(seed), out = new Uint32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const c = at(x, y, r);
    out[y * N + x] = c ? ink(c) : 0;
  }
  TEX.set(name, out);
}
export function rows(name, palette, lines) {
  paint(name, 1, (x, y) => palette[(lines[y] ?? "")[x]] ?? null);
}
// Spots: the first colour is the base, the others are short strokes
function spots(name, seed, colors, count = 30) {
  const r = dice(seed), map = new Array(N * N).fill(0);
  for (let i = 0; i < count; i++) {
    const c = 1 + Math.floor(r() * (colors.length - 1)), x = Math.floor(r() * N), y = Math.floor(r() * N), w = 1 + Math.floor(r() * 3);
    for (let k = 0; k < w; k++) map[y * N + (x + k) % N] = c;
    if (r() < 0.4) map[((y + 1) % N) * N + x] = c;
  }
  paint(name, seed, (x, y) => colors[map[y * N + x]]);
  return map;
}
function planks(name, seed, [base, light, dark, seam]) {
  const r = dice(seed), joint = [3, 11, 6, 14], grain = Array.from({ length: 64 }, () => r());
  paint(name, seed, (x, y, q) => {
    const row = y >> 2, in4 = y & 3;
    if (in4 === 3) return seam;
    if (x === joint[row]) return seam;
    if (in4 === 0) return grain[(row * 16 + (x >> 2)) % 64] < 0.75 ? light : base;
    return grain[(row * 7 + in4 * 3 + (x >> 1)) % 64] < 0.22 ? dark : q() < 0.06 ? light : base;
  });
}
function bricks(name, seed, [base, light, dark, seam], tall = 4, wide = 8) {
  const r = dice(seed), tone = Array.from({ length: 64 }, () => r());
  paint(name, seed, (x, y, q) => {
    const row = Math.floor(y / tall), sx = (x + (row & 1) * (wide >> 1)) % N, col = Math.floor(sx / wide);
    if (y % tall === tall - 1 || sx % wide === wide - 1) return seam;
    if (y % tall === 0) return light;
    return tone[(row * 5 + col) % 64] < 0.35 ? dark : q() < 0.08 ? light : base;
  });
}

spots("grass", 11, ["#69bf5e", "#5bb056", "#7bcd68", "#4fa24f", "#8ad873"], 46);
spots("grass2", 12, ["#5fb558", "#54a853", "#70c463", "#499a4b", "#7fd06c"], 46);
spots("dirt", 13, ["#8f633f", "#7d5434", "#a0724a", "#6c472b", "#b08256"], 34);
spots("stone", 14, ["#8f97a1", "#828a95", "#9ca4ad", "#747c87", "#a8b0b8"], 34);
spots("deep", 15, ["#6d7583", "#606876", "#7a8290", "#535b69"], 30);
spots("sand", 16, ["#ecd9a0", "#e2cc8e", "#f5e6b6", "#d8bf7e"], 26);
spots("gravel", 17, ["#a39c92", "#8c857c", "#b8b1a6", "#777168", "#c9c2b6"], 60);
spots("soil", 18, ["#5e3d26", "#503320", "#6d4930", "#432918"], 40);
spots("snow", 19, ["#f4f8fc", "#e6eef6", "#ffffff", "#d9e5f0"], 20);
spots("cloudday", 21, ["#ffffff", "#f3f8fd", "#fafcff"], 12);
spots("cloudnight", 21, ["#5f70ad", "#5767a2", "#6779b8"], 12);
spots("smoke", 20, ["#d7dbe2", "#c6ccd6", "#e6e9ee"], 24);
spots("soot", 21, ["#555b66", "#474d58", "#666d79"], 24);
planks("planks", 22, ["#c4955a", "#d5a86b", "#b18349", "#8f6636"]);
planks("dark", 23, ["#80583a", "#926845", "#6f4a30", "#553723"]);
planks("blueplank", 24, ["#2f86cc", "#4a9ddf", "#2675b6", "#175589"]);
bricks("brick", 25, ["#b8573f", "#cc6e52", "#a24a35", "#7d3527"]);
bricks("masonry", 26, ["#9aa2ac", "#b0b7c0", "#8b939e", "#69717d"]);
bricks("bluestone", 27, ["#7d93b4", "#96aac7", "#6d83a5", "#4f6385"]);
bricks("plate", 28, ["#6f7989", "#8791a1", "#646e7e", "#474f5d"], 8, 8);
bricks("roofgreen", 29, ["#12956f", "#2fb48d", "#0b8263", "#07563f"], 4, 4);
bricks("roofblue", 30, ["#2580c6", "#4a9fe0", "#1b72b8", "#114c7d"], 4, 4);
bricks("roofochre", 31, ["#cf7f22", "#e69a3e", "#ad5f0a", "#7a4205"], 4, 4);
bricks("roofred", 32, ["#cc5148", "#e06d62", "#b23d36", "#7d2722"], 4, 4);
bricks("cobble", 33, ["#8b929b", "#a2a9b1", "#79808a", "#5d646e"], 4, 5);

// Grass from the side: the fringe hangs over the soil
{
  const fringe = [4, 3, 5, 4, 3, 3, 5, 6, 4, 3, 4, 5, 3, 4, 6, 4], top = TEX.get("grass"), under = TEX.get("dirt");
  const out = new Uint32Array(N * N);
  for (let i = 0; i < N * N; i++) out[i] = (i >> 4) < fringe[i & 15] ? top[i] : (i >> 4) === fringe[i & 15] ? ink("#6b4b2b") : under[i];
  TEX.set("grassside", out);
}
paint("log", 34, (x, y, r) => (x % 5 === 0 ? "#4f3622" : (x + (y >> 2)) % 5 === 2 ? "#7d5a3a" : r() < 0.12 ? "#5a3f28" : "#6b4b2f"));
paint("logtop", 35, (x, y) => {
  const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
  return d > 7 ? "#5a3f28" : Math.floor(d) % 2 ? "#c79f68" : "#b0874f";
});
const leaves = (name, seed, c) => { const m = spots(name, seed, c, 70); void m; };
leaves("leaf", 36, ["#3f9450", "#2f7d43", "#54aa5d", "#256a39", "#6bbf69"]);
leaves("pine", 37, ["#2a7a58", "#1f6648", "#388f69", "#17523a"]);
leaves("gold", 38, ["#e9b13c", "#d6992a", "#f7c95b", "#bb8b1c", "#ffdc82"]);
leaves("pink", 39, ["#ee9db4", "#e2859f", "#f8b9ca", "#d06f8c"]);

for (let f = 0; f < 4; f++) paint(`water${f}`, 40, (x, y) => {  // four frames: the glints run diagonally
  const w = Math.sin((x + f * 4) * 0.785 + Math.sin(y * 0.785) * 1.4) + Math.sin((y * 2 + x - f * 4) * 0.3927);
  return w > 1.75 ? "#d4f1ff" : w > 1.1 ? "#6fbcf0" : w > -0.6 ? "#4aa0e2" : "#3f93d9";
});
for (let f = 0; f < 4; f++) paint(`fall${f}`, 41, (x, y) => {
  const w = Math.sin(x * 2.1) * 3 + ((y - f * 4 + 32) % 16) + x % 3;
  return w % 8 < 1.6 ? "#e8f8ff" : w % 8 < 3.4 ? "#8fd0f7" : x % 4 === 0 ? "#3a8dd4" : "#5aaee9";
});
for (let f = 0; f < 4; f++) paint(`fire${f}`, 50 + f, (x, y, r) => {
  const tip = 1.6 + 1.6 * Math.sin(x * 0.9 + f * 1.6) + Math.sin(x * 2.3 - f * 2.4), h = y - tip;
  return h < 0 ? "#2b1712" : h < 1 ? "#e2542a" : h < 2.6 ? "#ff8f2e" : h < 4.6 || r() < 0.2 ? "#ffc648" : "#fff0b0";
});

// Rails: gravel, ties, two threads. One texture for each straight piece and each bend
const bed = TEX.get("gravel");
function rail(name, test, tie) {
  const out = new Uint32Array(N * N), r = dice(60);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const t = test(x, y);
    out[y * N + x] = t === 2 ? ink("#e9eef5") : t === 1 ? ink("#7c8797") : tie(x, y) ? ink(r() < 0.3 ? "#835a36" : "#734d2d") : bed[y * N + x];
  }
  TEX.set(name, out);
}
const pair = (a) => (a === 3 || a === 11 ? 2 : a === 4 || a === 12 ? 1 : 0);
rail("railx", (x, y) => pair(y), (x, y) => x % 4 < 2 && y > 0 && y < 15);
rail("raily", (x, y) => pair(x), (x, y) => y % 4 < 2 && x > 0 && x < 15);
const bend = (cx, cy) => [(x, y) => { const d = Math.round(Math.hypot(x + 0.5 - cx, y + 0.5 - cy)); return pair(d === 4 || d === 5 ? d - 1 : d === 12 || d === 13 ? d - 1 : 0); },
  (x, y) => { const d = Math.hypot(x - cx, y - cy), a = Math.atan2(Math.abs(y + 0.5 - cy), Math.abs(x + 0.5 - cx)); return d > 1.5 && d < 15 && Math.floor(a * 5.2) % 2 === 0; }];
rail("railnw", ...bend(0, 0)); rail("railse", ...bend(16, 16));

// Ore: lumps of four colours
const LUMPS = ["................", "..ab.......ab...", ".aabb.....aabb..", ".abbc......bbc..", "..bc............", "........ab......", ".......aabbb....", ".......abbbc....",
  "........bbc.....", "..ab........ab..", ".aabb......aabb.", ".abbbc.....abbbc", "..bcc.......bcc.", "......ab........", ".....abbc.......", "......cc........"];
for (const [name, a, b, c] of [["orered", "#ff9d92", "#dd574e", "#8f322c"], ["oregold", "#fff0b5", "#f6bf3f", "#9a6c14"], ["oreblue", "#a8dcff", "#2f8bd8", "#17507f"], ["oregreen", "#a5f0d3", "#1cb585", "#0a5e49"]]) {
  const stone = TEX.get("stone"), out = Uint32Array.from(stone);
  LUMPS.forEach((l, y) => [...l].forEach((ch, x) => { const i = y * N + x; if (ch !== ".") out[i] = ink({ a, b, c }[ch]); else if (x === 15 || y === 15) out[i] = ink("#646c77"); else if (x === 0 || y === 0) out[i] = ink("#a8b0b8"); }));
  TEX.set(name, out);
}

const G = { k: "#2c323d", d: "#474f5d", m: "#6f7989", l: "#9aa4b3", w: "#e9eef5", y: "#ffd36b", o: "#e69a3e", b: "#8f5a1a", r: "#c0423b", g: "#2fb48d", G: "#0b8263", u: "#1b72b8", U: "#7cc0f2", n: "#7d5434", N: "#5a3a22", p: "#c4955a", P: "#e0b67a", s: "#8f6636", c: "#fff6dc", C: "#e8d7ab" };
// Parcel: cardboard, ribbon, green label
rows("boxside", G, [
  "PPPPPPyyyyPPPPPP", "PpppppyccypppppP", "PpppppyyyypppppP", "PpppppyoyypppppP", "pppppppppppppppp", "pppppppppppppppp", "pccccpppppppsspp", "pcGGcppppppssssp",
  "pcGgcpppppppsspp", "pccccpppppppsspp", "pppppppppppppppp", "pppppppppppppppp", "pspppppppppppppp", "pppppppppppppspp", "ssssssssssssssss", "ssssssssssssssss"]);
rows("boxtop", G, [
  "PPPPPPyyyyPPPPPP", "PpppppyccypppppP", "PpppppyccypppppP", "PpppppyccypppppP", "PpppppyccypppppP", "PpppppyccypppppP", "yyyyyyyccyyyyyyy", "yccccccccccccccy",
  "yccccccccccccccy", "yyyyyyyccyyyyyyy", "PpppppyccypppppP", "PpppppyccypppppP", "PpppppyccypppppP", "PpppppyccypppppP", "PpppppyccypppppP", "PPPPPPyyyyPPPPPP"]);
// A smaller one for the cart
rows("p12side", G, ["PPPPyyyyPPPP", "PpppyccypppP", "PpppyyyypppP", "PpppyooypppP", "pppppppppppp", "pccccppppssp", "pcGGcpppssss", "pcGgcppppssp", "pccccppppssp", "pppppppppppp", "ppspppppppsp", "ssssssssssss"]);
rows("p12top", G, ["PPPPyyyyPPPP", "PpppyccypppP", "PpppyccypppP", "PpppyccypppP", "yyyyyccyyyyy", "yccccccccccy", "yccccccccccy", "yyyyyccyyyyy", "PpppyccypppP", "PpppyccypppP", "PpppyccypppP", "PPPPyyyyPPPP"]);
rows("boxin", G, Array(16).fill("NNNNNNNNNNNNNNNN"));
rows("crate", G, [
  "nnnnnnnnnnnnnnnn", "nPPPPPPPPPPPPPPn", "nPnppppppppppnPn", "nPnnppppppppnnPn", "nPpnnppppppnnpPn", "nPppnnppppnnppPn", "nPpppnnppnnpppPn", "nPppppnnnnppppPn",
  "nPppppnnnnppppPn", "nPpppnnppnnpppPn", "nPppnnppppnnppPn", "nPpnnppppppnnpPn", "nPnnppppppppnnPn", "nPnppppppppppnPn", "nPPPPPPPPPPPPPPn", "nnnnnnnnnnnnnnnn"]);
// Workbench: marking on top, tools on the side
rows("benchtop", G, [
  "nnnnnnnnnnnnnnnn", "nPPPPPPPPPPPPPPn", "nPuuuuuuuuuuuuPn", "nPuPPPuPPPuPPuPn", "nPuPPPuPPPuPPuPn", "nPuPPPuPPPuPPuPn", "nPuuuuuuuuuuuuPn", "nPuPPPuPPPuPPuPn",
  "nPuPPPuPPPuPPuPn", "nPuPPPuPPPuPPuPn", "nPuuuuuuuuuuuuPn", "nPuPPPuPPPuPPuPn", "nPuPPPuPPPuPPuPn", "nPuuuuuuuuuuuuPn", "nPPPPPPPPPPPPPPn", "nnnnnnnnnnnnnnnn"]);
rows("benchside", G, [
  "PPPPPPPPPPPPPPPP", "nnnnnnnnnnnnnnnn", "nppppppnnppppppn", "npdddppnnpplwlpn", "npdddppnnpplwlpn", "nppnpppnnppplppn", "nppnpppnnppplppn", "nppnpppnnppplppn",
  "nppnpppnnpppnppn", "nppnpppnnpppnppn", "nppppppnnppppppn", "nnnnnnnnnnnnnnnn", "npppppnnnnpppppn", "nppppnnnnnnppppn", "nnnnnnnnnnnnnnnn", "NNNNNNNNNNNNNNNN"]);
rows("tools", G, [
  "ssssssssssssssss", "spppppppppppppps", "spddddpppplllpps", "spddddppppldlpps", "sppnnpppppplpppl", "sppnnpppppplppll", "sppnnppppppnpplp", "sppnnppppppnplpp",
  "sppnnppppppnpppp", "sppnnppppppnpppp", "sppppppppppppppp", "sppllllllllnnpps", "spplplplplpnnpps", "sppppppppppppppp", "sppppppppppppppp", "ssssssssssssssss"]);
// Furnace: the mouth is open or covered
const oven = (fill) => ["dddddddddddddddd", "dmmmmmmmmmmmmmmd", "dmllllllllllllmd", "dmlkkkkkkkkkklmd", ...Array(6).fill(0).map(fill), "dmlkkkkkkkkkklmd", "dmllllllllllllmd", "dmmmmmmmmmmmmmmd", "dmkmkmkmkmkmkmmd", "dmmmmmmmmmmmmmmd", "dddddddddddddddd"];
rows("oven", G, oven((_, i) => (i % 2 ? "dmlkdkdkdkdkklmd" : "dmlkkkkkkkkkklmd")));
rows("ovenhole", G, oven(() => "dml..........lmd"));
// Stripes of the sandbox and the target
paint("hazard", 61, (x, y) => (y < 1 || y > 14 ? "#4a3520" : (x + y) % 8 < 4 ? "#f0a63a" : "#4a3f35"));
rows("target", G, [
  "................", "....rrrrrrrr....", "...rwwwwwwwwr...", "..rwwrrrrrrwwr..", ".rwwr......rwwr.", ".rwr..rrrr..rwr.", ".rwr.rwwwwr.rwr.", ".rwr.rwrrwr.rwr.",
  ".rwr.rwrrwr.rwr.", ".rwr.rwwwwr.rwr.", ".rwr..rrrr..rwr.", ".rwwr......rwwr.", "..rwwrrrrrrwwr..", "...rwwwwwwwwr...", "....rrrrrrrr....", "................"]);
paint("board", 62, (x, y) => { const d = Math.hypot(x - 7.5, y - 7.5); return d > 7.6 ? "#c4955a" : d < 1.8 || (d > 4 && d < 6) ? "#c0423b" : "#f6efe0"; });
// Window: dark and lit
const pane = (a, b) => ["nnnnnnnnnnnnnnnn", ...Array(6).fill(`n${a}${b}${a}${a}${a}${a}nn${a}${a}${a}${b}${a}${a}n`), "nnnnnnnnnnnnnnnn", "nnnnnnnnnnnnnnnn", ...Array(6).fill(`n${a}${a}${a}${b}${a}${a}nn${b}${a}${a}${a}${a}${a}n`), "nnnnnnnnnnnnnnnn"];
rows("windowoff", { ...G, a: "#49647f", q: "#7f9cb8" }, pane("a", "q"));
rows("windowon", { ...G, a: "#ffcf5c", q: "#fff3c0" }, pane("a", "q"));
rows("door", G, [
  "NNNNNNNNNNNNNNNN", "NssssssNNssssssN", "NsUUUUsNNsUUUUsN", "NsUUUUsNNsUUUUsN", "NsUUUUsNNsUUUUsN", "NssssssNNssssssN", "NsppppsNNsppppsN", "NsppppsNNsppppsN",
  "NsppppsyysppppsN", "NsppppsNNsppppsN", "NsppppsNNsppppsN", "NssssssNNssssssN", "NsppppsNNsppppsN", "NsppppsNNsppppsN", "NssssssNNssssssN", "NNNNNNNNNNNNNNNN"]);
// Book: two pages with lines
rows("page", G, [
  "CccccccCCccccccC", "ccccccccccccccc.", "cuuuuucCcuuuuuuc", "ccccccccCccccccc", "cuuuuuuCcuuuucCc", "ccccccccCccccccc", "cuuuucccCuuuuuuc", "ccccccccCccccccc",
  "cuuuuuucCcyyyycc", "ccccccccCcyyyycc", "cuuucccCccyyyycc", "cccccccccccccccc", "CccccccCCccccccC", "CCCCCCCCCCCCCCCC", "uuuuuuuuuuuuuuuu", "uuuuuuuuuuuuuuuu"]);
paint("gauge", 63, (x, y) => (y % 4 === 3 || x % 4 === 3 ? "#474f5d" : "#5d6777"));
paint("grid9", 64, (x, y) => (x % 5 === 0 || y % 5 === 0 ? "#7a4205" : "#e9c48f"));
paint("iron", 65, (x, y, r) => (y === 0 ? "#c9d1dc" : y === 15 ? "#5d6777" : r() < 0.1 ? "#8791a1" : "#9aa4b3"));
paint("stripe", 66, (x) => (x % 8 < 4 ? "#1b72b8" : "#f4f8fc"));
paint("cloth", 67, (x) => (x % 8 < 4 ? "#0b8263" : "#f4f8fc"));
paint("glass", 68, (x, y) => (x === 0 || y === 0 || x === 15 || y === 15 ? "#e9f6ff" : x + y === 9 || x + y === 10 || x + y === 19 ? "#d6f0ff" : null));
paint("moon", 69, (x, y) => ([[4, 4], [5, 4], [4, 5], [5, 5], [10, 7], [11, 7], [10, 8], [6, 11], [7, 11], [12, 12], [3, 9]].some(([a, b]) => a === x && b === y) ? "#c3cde0" : x < 1 || y < 1 ? "#ffffff" : "#e6ecf8"));
paint("sun", 70, (x, y) => { const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)); return d > 7 ? "#ffd36b" : d > 5 ? "#ffe28f" : "#fff3c4"; });
// Cracks: four steps, each wider than the one before
const crackLines = [[[7, 7], [8, 8], [7, 9], [9, 7], [6, 6]], [[10, 6], [5, 5], [6, 10], [11, 5], [9, 9], [10, 10]], [[4, 5], [3, 6], [5, 11], [4, 12], [12, 4], [12, 3], [11, 10], [12, 11], [8, 5], [8, 4]], [[2, 6], [1, 7], [4, 13], [13, 2], [13, 11], [14, 12], [8, 3], [9, 2], [6, 13], [6, 14], [3, 3], [2, 2], [12, 7], [13, 8], [14, 8]]];
for (let s = 1; s <= 4; s++) {
  const on = new Set(crackLines.slice(0, s).flat().map(([x, y]) => y * N + x));
  paint(`crack${s}`, 71, (x, y) => (on.has(y * N + x) ? "#3a2c1c" : on.has(y * N + x - 1) ? "#ffe1a6" : null));
}
paint("edge", 74, (x, y) => { const d = Math.min(x, y, 15 - x, 15 - y); return d === 0 ? "#1d140b" : d === 1 ? "#fff3cf" : null; });  // frame under the pointer
// The arrow that points at the current station and the stop sign: flat, they face the viewer
const SIGN = { k: "#2a1c08", y: "#ffd36b", Y: "#fff3c4", o: "#e09a1e", r: "#e2453c", R: "#ff8b80", d: "#9b2620", w: "#ffffff" };
rows("arrow", SIGN, [".......kk.......", "......kYok......", ".....kYyyok.....", "....kYyyyyok....", "...kYyyyyyyok...", "..kYyyyyyyyyok..", ".kYyyyyyyyyyyok.", "kYYYYYyyyyyyyook",
  "kkkkkYyyyyokkkkk", "....kYyyyyok....", "....kYyyyyok....", "....kYyyyyok....", "....kYyyyyok....", "....kYyyyyok....", "....kYoooook....", "....kkkkkkkk...."]);
rows("alarm", SIGN, ["....kkkkkkkk....", "...kRRRRRRRrk...", "..kRrrrwwrrrdk..", ".kRrrrrwwrrrrdk.", "kRrrrrrwwrrrrrdk", "kRrrrrrwwrrrrrdk", "kRrrrrrwwrrrrrdk", "kRrrrrrwwrrrrrdk",
  "kRrrrrrrrrrrrrdk", "kRrrrrrwwrrrrrdk", ".kRrrrrwwrrrrdk.", "..kRrrrrrrrrdk..", "...krdddddddk...", "....kkkkkkkk....", "......kk........", "................"]);
// The block under trial: a wide bevel and four rivets
paint("violetblock", 75, (x, y, r) => (x === 0 || y === 0 ? "#c3a4ef" : x === 15 || y === 15 ? "#5f3f96" : (x === 3 || x === 12) && (y === 3 || y === 12) ? "#e2d2fa" : r() < 0.12 ? "#a37bdb" : "#9268cf"));
// Chest: metal trim, the lock is on the left face
const trim = (lock) => (x, y) => (x < 2 || y < 2 ? "#ffd36b" : lock && x > 9 && x < 16 && y < 7 ? (y < 5 && x > 10 && x < 15 ? "#fff3c4" : "#bb8b1c") : (y - 2) % 5 === 4 ? "#0a5e49" : (x + y) % 7 === 0 ? "#12956f" : "#0b8263");
paint("chest", 72, trim(false)); paint("chestlock", 73, trim(true));

// A plain cube: lit edges, any size
const COLORS = { red: "#d9574f", yellow: "#ffcf5c", blue: "#2f8bd8", green: "#2fb48d", ochre: "#d98a2b", violet: "#9268cf", white: "#f4f8fc", teal: "#4fc4c9", pink: "#ee8fab", dark: "#474f5d", black: "#262b35", wood: "#8f6636", lime: "#a6dd62", grey: "#8f97a1", cream: "#fff1c9", brown: "#6b4b2f", navy: "#174a78", forest: "#0b8263", off: "#59606c", warn: "#ffb52e", ok: "#3fe08f", bad: "#ff5a4d", plum: "#7a3f74", iron: "#9aa4b3", snow: "#ffffff", sky: "#bfe2fa", flame: "#ff9d35" };
export const COLOR = COLORS;
const lit = (s, k) => "#" + rgb(s).map((v) => Math.max(0, Math.min(255, Math.round(k > 0 ? v + (255 - v) * k : v * (1 + k)))).toString(16).padStart(2, "0")).join("");
function plain(color, w, h) {  // a w×h face: light edge at the top and left, dark at the bottom and right
  const name = `=${color}.${w}.${h}`;
  if (!TEX.has(name)) {
    const base = COLORS[color] ?? color;
    paint(name, 1, (x, y) => (w < 4 || h < 4 ? base : y === 0 || x === 0 ? lit(base, 0.32) : y === h - 1 || x === w - 1 ? lit(base, -0.2) : x === 2 && y === 2 && w > 6 && h > 6 ? lit(base, 0.65) : base));
  }
  return TEX.get(name);
}

const BLOCK = {  // top, left and right faces when they differ
  grass: ["grass", "grassside", "grassside"], grass2: ["grass2", "grassside", "grassside"], log: ["logtop", "log", "log"], box: ["boxtop", "boxside", "boxside"],
  p12: ["p12top", "p12side", "p12side"], boxopen: ["boxin", "boxside", "boxside"], bench: ["benchtop", "benchside", "benchside"], chest: ["chest", "chestlock", "chest"], oven: ["plate", "oven", "plate"], ovenhole: ["plate", "ovenhole", "plate"],
  railx: ["railx", "gravel", "gravel"], raily: ["raily", "gravel", "gravel"], railnw: ["railnw", "gravel", "gravel"], railse: ["railse", "gravel", "gravel"],
  book: ["page", "=navy.16.16", "=navy.16.16"], soil: ["soil", "dark", "dark"], table9: ["grid9", "roofochre", "roofochre"], belt: ["gauge", "plate", "plate"], house: ["planks", "planks", "planks"],
};

// ── Bricks ──
// A brick is { x, y, z, dx, dy, dz, t }: corner, sizes, name of a block or of a plain colour. The colour "hole" rubs out what is behind it
export const box = (x, y, z, dx, dy, dz, t, only) => ({ x, y, z, dx, dy, dz, t, only });

export function define(name, top, left, right) { BLOCK[name] = [top, left, right]; }  // a block with different faces
export const cube = (t) => faces({ t, dx: N, dy: N, dz: N });  // three faces of a whole block
const swatches = new Map();
export function swatch(t) {  // colours of the crumbs come from the texture of the block
  if (!swatches.has(t)) {
    const hex = (v) => "#" + [v & 255, v >> 8 & 255, v >> 16 & 255].map((c) => (c & 240 | 8).toString(16).padStart(2, "0")).join(""), list = cube(t).flatMap((f) => [35, 73, 118, 150, 204].map((i) => f[i])).filter(Boolean).map(hex);
    swatches.set(t, list.length ? [...new Set(list)] : ["#e8f8f8"]);
  }
  return swatches.get(t);
}

function faces(b) {
  const def = BLOCK[b.t];
  if (def) return def.map((n) => TEX.get(n) ?? plain("navy", 16, 16));
  if (TEX.has(b.t)) { const t = TEX.get(b.t); return [t, t, t]; }
  return [plain(b.t, b.dx, b.dy), plain(b.t, b.dx, b.dz), plain(b.t, b.dy, b.dz)];
}

export const sorted = (list) => arrange(list.map((b) => ({ b, hull: hull(b.x, b.y, b.z, b.dx, b.dy, b.dz) }))).map((n) => n.b);

// Height map: shadows of the sun and darker corners are counted from it
export class Heights {
  constructor(x, y, w, h, sun = true) { Object.assign(this, { x, y, w, h, sun }); this.map = new Int16Array(w * h).fill(-999); this.max = 0; }
  at(x, y) {
    x = Math.floor(x) - this.x; y = Math.floor(y) - this.y;
    return x < 0 || y < 0 || x >= this.w || y >= this.h ? -999 : this.map[y * this.w + x];
  }
  add(b) {
    const top = b.z + b.dz;
    this.max = Math.max(this.max, top);
    for (let y = Math.max(0, b.y - this.y); y < Math.min(this.h, b.y + b.dy - this.y); y++) for (let x = Math.max(0, b.x - this.x); x < Math.min(this.w, b.x + b.dx - this.x); x++) {
      const i = y * this.w + x;
      if (this.map[i] < top) this.map[i] = top;
    }
  }
  shade(x, y, z) {  // the sun is on the left, shadows fall to the right
    if (!this.sun) return false;
    if (this.at(x, y) > z + 1) return true;
    for (let k = 1; z + k * 0.95 < this.max; k++) if (this.at(x - k * 0.7, y + k * 0.7) > z + k * 0.95) return true;
    return false;
  }
  corner(x, y, z) {
    let n = 0;
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { if (this.at(x + a * 2, y + b * 2) > z + 1) n += 2; else if (this.at(x + a * 4, y + b * 4) > z + 1) n += 1; }
    return 1 - Math.min(4, n) * 0.075;
  }
}

export const SIDE = [[1, 1, 1], [0.84, 0.84, 0.88], [0.62, 0.63, 0.72]];
export function tint(c, m) { return pack((c & 255) * m[0], (c >> 8 & 255) * m[1], (c >> 16 & 255) * m[2]); }

function lightFace(b, side, tex, field) {
  const w = side === 2 ? b.dy : b.dx, h = side === 0 ? b.dy : b.dz, out = new Uint32Array(w * h);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const c = tex[(j & 15) * N + (i & 15)];
    if (!c) continue;
    let m = SIDE[side];
    if (field) {
      const x = side === 0 ? b.x + i : side === 1 ? b.x + i : b.x + b.dx, y = side === 0 ? b.y + j : side === 1 ? b.y + b.dy : b.y + b.dy - 1 - i, z = side === 0 ? b.z + b.dz : b.z + b.dz - 1 - j;
      let k = side === 0 ? field.corner(x, y, z) : 1;
      if (side) { const up = z - field.at(x, y); if (up >= 0 && up < 4) k = 0.8 + up * 0.05; }
      m = !(side && b.rim) && field.shade(x, y, z) ? (side === 2 ? [m[0] * 0.86 * k, m[1] * 0.88 * k, m[2] * 0.92 * k] : [m[0] * 0.66 * k, m[1] * 0.72 * k, m[2] * 0.84 * k]) : [m[0] * k, m[1] * k, m[2] * k];
    }
    out[j * w + i] = tint(c, m);
  }
  return out;
}

export function sheet(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, w); c.height = Math.max(1, h);
  return c;
}

// Bakes bricks into one picture. A brick marked rim gets no falling shadow on its sides: at the edge of the island it would cut the cube diagonally.
// u is the number of picture points in a texture point. The origin of the world lands at (x, y) of the picture, hull is the box around all the bricks.
export function bake(list, u, { field = null, order = true, grey = false } = {}) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const b of list) {
    x0 = Math.min(x0, (b.x - b.y - b.dy) * u); x1 = Math.max(x1, (b.x + b.dx - b.y) * u);
    y0 = Math.min(y0, (b.x + b.y) * u / 2 - (b.z + b.dz) * u); y1 = Math.max(y1, (b.x + b.dx + b.y + b.dy) * u / 2 - b.z * u);
  }
  x0 = Math.floor(x0); y0 = Math.floor(y0); x1 = Math.ceil(x1); y1 = Math.ceil(y1);
  const w = x1 - x0, h = y1 - y0, c = sheet(w, h), g = c.getContext("2d"), image = g.createImageData(c.width, c.height), data = new Uint32Array(image.data.buffer);
  for (const b of order ? sorted(list) : list) {
    const rub = b.t === "hole", tex = faces(rub ? { ...b, t: "black" } : b), only = b.only ?? 7;
    const left = (b.x - b.y - b.dy) * u, right = (b.x + b.dx - b.y) * u, mid = (b.x + b.dx - b.y - b.dy) * u;
    if (only & 1) {
      const f = lightFace(b, 0, tex[0], field), top = (b.z + b.dz) * u;
      for (let py = Math.floor((b.x + b.y) * u / 2 - top); py < (b.x + b.dx + b.y + b.dy) * u / 2 - top; py++) for (let px = left; px < right; px++) {
        const a = (px + 0.5) / u, s = 2 * (py + 0.5 + top) / u, tx = Math.floor((a + s) / 2 - b.x), ty = Math.floor((s - a) / 2 - b.y);
        if (tx < 0 || ty < 0 || tx >= b.dx || ty >= b.dy) continue;
        const v = f[ty * b.dx + tx];
        if (v) data[(py - y0) * w + px - x0] = rub ? 0 : v;
      }
    }
    for (const side of [1, 2]) {
      if (!(only & (side === 1 ? 2 : 4))) continue;
      const wide = side === 1 ? b.dx : b.dy, f = lightFace(b, side, tex[side], field), from = side === 1 ? left : mid;
      for (let k = 0; k < wide * u; k++) {
        const px = from + k, along = (k + 0.5) / u, tx = Math.floor(along);
        const foot = side === 1 ? (b.x + along + b.y + b.dy) * u / 2 - b.z * u : (b.x + b.dx + b.y + b.dy - along) * u / 2 - b.z * u;
        for (let py = Math.floor(foot - b.dz * u); py < foot; py++) {
          const ty = Math.floor(b.dz - (foot - py - 0.5) / u);
          if (ty < 0 || ty >= b.dz) continue;
          const v = f[ty * wide + tx];
          if (v) data[(py - y0) * w + px - x0] = rub ? 0 : v;
        }
      }
    }
  }
  if (grey) for (let i = 0; i < data.length; i++) {  // a skipped station: almost no colour
    const v = data[i];
    if (!v) continue;
    const r = v & 255, gr = v >> 8 & 255, bl = v >> 16 & 255, m = r * 0.3 + gr * 0.55 + bl * 0.15;
    data[i] = pack(m * 0.72 + r * 0.16 + 18, m * 0.72 + gr * 0.16 + 20, m * 0.72 + bl * 0.16 + 26);
  }
  g.putImageData(image, 0, 0);
  return { c, x: -x0, y: -y0, hull: around(list) };
}

export function flat(name, k) {  // a texture without a tilt: the sun, the moon
  const c = sheet(N * k, N * k), g = c.getContext("2d"), t = TEX.get(name);
  t.forEach((v, i) => { if (v) { g.fillStyle = css([v & 255, v >> 8 & 255, v >> 16 & 255]); g.fillRect((i & 15) * k, (i >> 4) * k, k, k); } });
  return c;
}
