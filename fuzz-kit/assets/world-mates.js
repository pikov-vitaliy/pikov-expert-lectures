// Three cube helpers: blue with an antenna – the model, ochre with a striped lid – the sandbox, green with a yellow top – the program.
// The one whose step is going runs to its station. The others rest nearby; if nobody took the step, all three wait.
"use strict";
import { box, define, rows } from "./world-blocks.js";
import { ORDER, PARTS, ease, glide } from "./world-stations.js";
import { END, REST, onLane, onRails, roll } from "./world-places.js";

const KINDS = ["app", "model", "polygon"];
const TONES = { app: ["#8fe6c9", "#2fb48d", "#0b8263", "#bdf3df"], model: ["#9bd0f7", "#4a9ddf", "#1b72b8", "#f3a9bb"], polygon: ["#f6c37a", "#dc8f32", "#ad5f0a", "#f7b7a0"] };
// Faces 12×11: L – light, b – base, D – shade, k – eyes and mouth, w – glint, p – cheeks
const EYES = { open: ["bbwkbbbbwkbb", "bbkkbbbbkkbb", "bbkkbbbbkkbb"], shut: ["bbbbbbbbbbbb", "bbbbbbbbbbbb", "bbkkbbbbkkbb"], glad: ["bbkkbbbbkkbb", "bkbbkbbkbbkb", "bbbbbbbbbbbb"], wide: ["bbwwkbbkwwbb", "bbwkkbbkkwbb", "bbwwkbbkwwbb"] };
const MOUTH = { smile: ["bpbbkbbkbbpb", "bpbbbkkbbbpb", "bbbbbbbbbbbb"], open: ["bpbkkkkkkbpb", "bpbbkrrkbbpb", "bbbbbkkbbbbb"], oh: ["bbbbbkkbbbbb", "bbbbbkkbbbbb", "bbbbbbbbbbbb"], sad: ["bbbbbkkbbbbb", "bbbbkbbkbbbb", "bbbbbbbbbbbb"], calm: ["bpbbbkkbbbpb", "bbbbbbbbbbbb", "bbbbbbbbbbbb"] };
const MOODS = { smile: ["open", "smile"], blink: ["shut", "smile"], glad: ["glad", "open"], sleep: ["shut", "calm"], sad: ["open", "sad"], oh: ["wide", "oh"], back: null };
for (const kind of KINDS) for (const [mood, face] of Object.entries(MOODS)) {
  const [L, b, D, p] = TONES[kind], blank = "bbbbbbbbbbbb", inner = face ? [blank, ...EYES[face[0]], ...MOUTH[face[1]], blank, blank] : Array(9).fill(blank);
  rows(`face.${kind}.${mood}`, { L, b, D, p, k: "#1c2430", w: "#ffffff", r: "#c0423b" }, ["L".repeat(12), ...inner.map((l) => `L${l.slice(1, 11)}D`), "D".repeat(12)]);
}
for (const kind of KINDS) {
  const [L, b, D] = TONES[kind];
  rows(`crown.${kind}`, { L, b, D }, ["L".repeat(12), ...Array(10).fill(`L${"b".repeat(10)}D`), "D".repeat(12)]);
  for (const mood of Object.keys(MOODS)) { define(`mate.${kind}.0.${mood}`, `crown.${kind}`, `face.${kind}.back`, `face.${kind}.${mood}`); define(`mate.${kind}.1.${mood}`, `crown.${kind}`, `face.${kind}.${mood}`, `face.${kind}.back`); }
}
const HATS = {
  app: [box(3, 3, 0, 6, 6, 5, "yellow")],
  model: [box(5, 5, 0, 2, 2, 3, "dark"), box(4, 4, 3, 4, 4, 3, "yellow")],
  polygon: [box(-1, -1, 0, 14, 14, 3, "hazard")],
};
const SHADE = { app: "forest", model: "#1b72b8", polygon: "#ad5f0a" };
// dir: 0 looks right and down, 1 left and down, 2 and 3 show the back. pose: n stands, a and b are steps, s and t sits and swings the legs, u hands up, h shrugs
PARTS.mate = (kind, dir, mood, pose) => {
  const sit = pose === "s" || pose === "t", z = sit ? 0 : 2, side = +dir % 2, arm = pose === "u" ? 10 : pose === "h" ? 8 : 4, far = pose === "h" ? 3 : 0, c = SHADE[kind], step = pose === "a" ? 1 : pose === "b" ? -1 : 0;
  const feet = sit ? [box(12, 1, pose === "s" ? -2 : 0, 3, 4, 2, "dark"), box(12, 7, pose === "s" ? 0 : -2, 3, 4, 2, "dark")] : [box(4 + step * 2, 1, 0, 5, 4, 2, "dark"), box(4 - step * 2, 7, 0, 5, 4, 2, "dark")];
  const arms = [box(5, -2 - far, z + arm, 3, 2 + far, 3, c), box(5, 12, z + arm, 3, 2 + far, 3, c)];
  const flip = (b) => (side ? { ...b, x: b.y, y: b.x, dx: b.dy, dy: b.dx } : b);
  return [...[...feet, ...arms].map(flip), box(0, 0, z, 12, 12, 11, `mate.${kind}.${side}.${dir > 1 ? "back" : mood}`), ...HATS[kind].map((b) => ({ ...b, z: b.z + z + 11 }))];
};
PARTS.rod = () => [...[0, 1, 2, 3, 4, 5, 6].map((i) => box(i * 2, 0, i * 2, 2, 1, 2, "wood")), box(15, 0, -8, 1, 1, 22, "#dfe9f2")];
PARTS.float = () => [box(0, 0, 0, 3, 3, 2, "white"), box(0, 0, 2, 3, 3, 2, "red")];
PARTS.fish = (way) => (way === "u" ? [box(2, 0, 4, 4, 3, 5, "ochre"), box(3, 0, 1, 2, 3, 3, "yellow"), box(1, 1, 0, 5, 1, 2, "flame"), box(4, 3, 6, 1, 1, 1, "black")] : [box(2, 0, 1, 4, 3, 5, "ochre"), box(3, 0, 6, 2, 3, 3, "yellow"), box(1, 1, 8, 5, 1, 2, "flame"), box(4, 3, 3, 1, 1, 1, "black")]);
PARTS.scroll = () => [box(0, 0, 0, 2, 6, 6, "wood"), box(2, 1, 1, 13, 4, 4, "cream"), box(7, 0, 0, 3, 6, 6, "red"), box(15, 0, 0, 2, 6, 6, "wood")];

// The workplace at each station and the work: [x, y, z, where it looks, (seconds of work) => [shift x, y, z, pose], the way to it from the path].
// The first leg of a way goes over the rails, except at the last station, where the rails end
const wave = (t, v) => Math.sin(t * v * 6.2832), hop = (t, v, up) => Math.abs(wave(t, v)) * up;
const DESKS = {
  unpack: [35, 15, 2, 1, (t) => { const q = t % 5; return q > 0.7 && q < 3.6 ? [0, 0, hop(t, 0.9, 7), "u"] : [0, 0, 0, q < 0.7 ? "u" : "n"]; }, [[66, 15, 0]]],
  build: [16, 33, 2, 0, (t) => { const k = t % 1.4; return [-3 * ease(k < 0.7 ? k / 0.2 : (1.4 - k) / 0.2), 0, hop(t, 0.71, 4), k < 0.5 ? "a" : "u"]; }, [[50, 68, 0], [16, 68, 0]]],
  targets: [5, 27, 54, 0, (t) => [0, 0, hop(t, 0.45, 1.5), "n"], [[5, 66, 0]]],
  harness: [50, 17, 0, 1, (t) => { const k = (t / 0.55) % 1; return [0, 0, k > 0.75 ? 0 : Math.sin(k / 0.75 * 3.1416) * 6, k > 0.25 && k < 0.8 ? "u" : "n"]; }, [[68, 51, 0], [68, 17, 0]]],
  samples: [15, 35, 2, 1, (t) => [wave(t, 0.09) * 9, 0, hop(t, 0.8, 3), Math.floor(t * 3.2) % 2 ? "a" : "b"], [[15, 66, 0]]],
  trial: [51, 16, 0, 1, (t) => [0, 0, (t / 0.24) % 1 < 0.35 ? 1 : 0, (t / 0.24) % 1 < 0.35 ? "u" : "n"], [[68, 51, 0], [68, 16, 0]]],
  review: [11, 33, 2, 0, (t) => { const q = t % 4.2; return q > 2.9 && q < 3.5 ? [2, 0, 4, "u"] : [0, 0, hop(t, 0.8, 1.5), "n"]; }, [[11, 66, 0]]],
  kit: [51, 16, 0, 1, (t) => { const k = (t / 0.85) % 1; return [0, 0, 2 * (1 - ease((k - 0.35) / 0.1) + ease((k - 0.75) / 0.1)), k > 0.45 && k < 0.75 ? "n" : "u"]; }, [[68, 51, 0], [68, 16, 0]]],
  folder: [42, 20, 4, 1, (t) => { const k = t % 1.6; return [0, 0, k < 0.6 ? Math.sin(k / 0.6 * 3.1416) * 8 : 0, k < 0.6 ? "u" : "n"]; }, [[66.5, 66.5, 0], [66.5, 20, 0]]],
};
const PARTY = [[29, 51, 0, 1, [[29, 66, 0]]], [53, 22, 0, 1, [[66.5, 66.5, 0], [66.5, 22, 0]]], [9, 51, 0, 1, [[9, 66, 0]]]];  // at the open chest
// No launch: one is on the platform, another on its roof, the third is fishing
const FREE = { app: [-101, -28, 31, 1, "sit", [[-101, 18.5, 0]]], model: [-127, -13, 4, 1, "sit", [[-127, 18.5, 0]]], polygon: [485, -520, 2, 0, "fish", [[468, -431, 0], [483, -440, 0], [484, -462, 2]]] };
const DOOR = { app: [36, 30, 12, 1, "greet"], model: [24, 60, 0, 1, "greet"], polygon: [10, -14, 63, 1, "greet"] };  // sign-in page: on the box, on the path and on the roof

const TURNS = [[0, 1, 2], [1, 0, 2], [0, 2, 1], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
const PUSH = 300, WALK = 105;  // points per second²; points per second
const near = new Map();
function beside(x, y) {  // the place on the path that is the closest to this point
  const id = `${x},${y}`;
  if (!near.has(id)) {
    let best = 0, far = Infinity;
    for (let s = 0; s <= END; s += 0.125) { const [a, b] = onLane(s, 1), d = (a - x) ** 2 + (b - y) ** 2; if (d < far) { far = d; best = s; } }
    near.set(id, best);
  }
  return near.get(id);
}
// Leg of a way from a to b, k from 0 to 1. A change of height is a jump: up over the higher end and down
function leg(a, b, k) {
  const drop = b.z - a.z, h = Math.max(0, drop) + (Math.abs(drop) > 30 ? 5 : 7.7), c = Math.abs(drop) > 3 ? 2 * h + 2 * Math.sqrt(h * h - h * drop) : drop;
  return [a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + c * k - (c - drop) * k * k];
}

export class Mates {
  constructor(scene) { this.s = scene; this.all = KINDS.map((kind, i) => ({ kind, i, poke: 0, x: 0, y: 0, z: 0, shift: [0, 0, 0], warm: 0 })); }

  want(m, slot) {
    if (this.s.kind === "login") { const [x, y, z, dir, mode] = DOOR[m.kind]; return { x, y, z, dir, mode, way: [] }; }
    const s = this.s, st = s.state, a = s.active(), h = s.map.stations[Math.max(0, a)], from = (g, way) => way.map(([x, y, z]) => ({ x: g.x + x, y: g.y + y, z }));
    if (a < 0) { const [x, y, z, dir, mode, way] = FREE[m.kind]; return { x, y, z, dir, mode, way: from({ x: 0, y: 0 }, way), cross: mode === "sit" }; }
    if (st.end === "folder") { const [x, y, z, dir, way] = PARTY[m.i]; return { x: h.x + x, y: h.y + y, z, dir, mode: st.kits > 0 ? "cheer" : "shrug", way: from(h, way), cross: m.i !== 1 }; }
    const sad = Object.values(st.stations).includes("failed") && !Object.values(st.stations).includes("now");
    const id = this.job(m.kind);
    if (id && !sad) { const g = s.map.stations[ORDER.indexOf(id)], [x, y, z, dir, , way] = DESKS[id]; return { x: g.x + x, y: g.y + y, z, dir, mode: "work", id, way: from(g, way), cross: id !== "folder" }; }
    const [cx, cy] = REST[a][slot];
    return { x: cx * 16 + 2, y: cy * 16 + 2, z: 0, dir: slot === 1 ? 0 : 1, mode: sad ? "sad" : "rest", way: [] };
  }
  job(kind) {  // the station that needs this helper: first of all the one where the cart is
    const { crew, head } = this.s.state;
    return crew[head] === kind ? head : ORDER.find((id) => crew[id] === kind);
  }
  send(now) {  // give everybody a place; now – at once, without running
    const slots = this.seats(this.all.filter((m) => !this.job(m.kind)));
    for (const m of this.all) {
      const to = this.want(m, slots.get(m) ?? 0), id = JSON.stringify(to);
      if (id === m.key) { if (now) this.land(m); continue; }
      const from = m.goal; m.key = id; m.goal = to;
      to.chain = [...to.way, { x: to.x, y: to.y, z: to.z }]; to.s = beside(to.chain[0].x, to.chain[0].y);
      if (now || !from) { this.land(m); continue; }
      m.run = this.route(m, to);
      if (!m.run) this.land(m);  // the same place, only another work
    }
    if (!now) this.plan();
  }
  // Who starts when: the whole way of all three is tried in advance, and a helper waits a little if it would bump into another one
  plan() {
    const moving = this.all.filter((m) => m.run).sort((a, b) => !!b.goal.id - !!a.goal.id), still = this.all.filter((m) => !m.run);
    const turns = moving.length === 3 ? TURNS : moving.length === 2 ? [[0, 1], [1, 0]] : [[0]];
    for (const turn of turns) if (moving.length && turn.every((i, k) => {
      const m = moving[i], first = turn.slice(0, k).map((j) => moving[j]);
      for (let wait = 0; wait < 3; wait += 0.5) { m.run.wait = wait; if (!this.bump([...still, ...first, m], this.s)) return true; }
      return false;
    })) return;
  }
  bump(list, { cart, speed }) {
    const ghost = Object.assign(Object.create(Mates.prototype), { s: { cart, speed: speed && { ...speed } }, all: list.map((m) => ({ ...m, pull: [...m.pull], run: m.run && { ...m.run } })) }), last = ghost.all.at(-1);
    for (let t = 0; t < 7 && last.run; t += 0.05) {
      if (ghost.s.speed && roll(ghost.s, 0.05)) ghost.s.speed = null;
      ghost.step(0.05);
      if (ghost.all.some((o) => o !== last && Math.abs(o.x - last.x) < 13 && Math.abs(o.y - last.y) < 13 && Math.abs(o.z - last.z) < 13)) return true;
    }
    return false;
  }
  seats(free) {  // who takes which resting place: so that all of them walk as little as possible
    const spots = REST[Math.max(0, this.s.active())], ways = free.length === 3 ? TURNS : free.length === 2 ? [[0, 1], [1, 0]] : [[0]];
    const far = (turn) => free.reduce((sum, m, i) => sum + Math.hypot(spots[turn[i]][0] * 16 + 2 - m.x, spots[turn[i]][1] * 16 + 2 - m.y), 0), best = ways.reduce((a, b) => (free.length && far(b) < far(a) - 1 ? b : a));
    return new Map(free.map((m, i) => [m, best[i]]));
  }
  // The way to a new place: back to the path by the same steps, along the path, then the steps of the new place. A helper on its way starts from where it is
  route(m, to) {
    const old = m.run, leave = m.home, step = m.step, points = [{ x: m.at3[0], y: m.at3[1], z: m.at3[2], home: leave, step, s: leave ? undefined : m.lane }], walk = (home, list) => { for (const [i, p] of list) points.push({ ...p, home, step: i }); };
    if (leave && leave.x === to.x && leave.y === to.y && leave.z === to.z) { points[0].home = m.home = to; walk(to, [...to.chain.entries()].slice(Math.floor(step) + 1)); }
    else {
      if (leave) walk(leave, [...leave.chain.entries()].slice(0, Math.floor(step) + (step % 1 ? 1 : 0)).reverse());
      const a = leave ? leave.s : m.lane, b = to.s, way = Math.sign(b - a) || 1;
      for (let k = 0, n = Math.max(1, Math.ceil(Math.abs(b - a) * 4)); k <= n; k++) { const s = a + (b - a) * k / n, [x, y] = onLane(s, way); points.push({ x, y, z: 0, s, way }); }
      walk(to, [...to.chain.entries()]);
    }
    if (points.length < 2) return null;
    const at = [0];
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i], h = a.home ?? b.home;
      b.over = !!h?.cross && a.home === b.home && a.step + b.step === 1 && a.step % 1 === 0;  // from the path over the rails or back
      b.jump = Math.abs(a.z - b.z) > 3;
      at.push(at[i - 1] + Math.max(0.01, Math.hypot(b.x - a.x, b.y - a.y)));
    }
    return { points, at, d: 0, v: old ? old.v * 0.5 : 0, wait: 0, held: 0, top: Math.max(WALK, Math.min(300, at.at(-1) / 3.2)) };
  }
  land(m) { const g = m.goal; Object.assign(m, { run: null, x: g.x, y: g.y, z: g.z, dir: g.dir, at3: [g.x, g.y, g.z], home: g, step: g.chain.length - 1, lane: undefined, way: 0, pull: [0, 0, 0] }); }

  // How far a helper may go now: it lets the cart pass, waits for a taken workplace and keeps its distance on the path
  clear(m, r, i) {
    const end = r.at.at(-1);
    let free = end;
    if (r.held > 6) return end;  // nobody waits forever, a rare meeting is better than a helper that never comes
    for (let k = i + 1; k < r.points.length && r.at[k - 1] < free; k++) {
      const a = r.points[k - 1], b = r.points[k];
      if (r.at[k - 1] < r.d - 0.5) continue;
      if (b.over && this.train(a, b)) free = r.at[k - 1];
      if (b.home === m.goal && a.home !== m.goal && m.goal.id && this.all.some((o) => o !== m && o.home?.id === m.goal.id && o.goal !== o.home)) free = r.at[k - 1];
    }
    if (m.way) for (const o of this.all) {
      if (o === m || o.way !== m.way || !o.run) continue;
      const gap = (o.lane - m.lane) * m.way * 16;
      if (gap > 0 && gap < 48 || (gap === 0 && o.i < m.i)) free = Math.min(free, r.d + Math.max(0, gap - 20));
    }
    if (r.held > 1.5) return free;
    for (const o of this.all) {  // somebody else is on the way: the first of the three has the right of way
      if (o === m || !o.at3 || (o.run && o.i > m.i && o.run.v > 1)) continue;
      const near = (p) => Math.abs(p[0] - o.x) < 14 && Math.abs(p[1] - o.y) < 14 && Math.abs(p[2] - o.z) < 14;
      if (near(m.at3)) continue;
      for (let d = r.d + 2, j = i; d < Math.min(free, r.d + r.v * r.v / (2 * PUSH) + 12); d += 3) {
        while (j < r.points.length - 2 && r.at[j + 1] <= d) j++;
        if (near(leg(r.points[j], r.points[j + 1], (d - r.at[j]) / (r.at[j + 1] - r.at[j])))) { free = Math.max(r.d, d - 4); break; }
      }
    }
    return free;
  }
  train(a, b) {
    const s = this.s, v = s.speed?.v ?? 0, x0 = Math.min(a.x, b.x) - 4, x1 = Math.max(a.x, b.x) + 16, y0 = Math.min(a.y, b.y) - 4, y1 = Math.max(a.y, b.y) + 16;
    return [0, 0.25, 0.5, 0.75].some((k) => { const [x, y] = onRails(s.cart + v * k).map((c) => c * 16); return x < x1 && x + 16 > x0 && y < y1 && y + 16 > y0; });
  }
  step(dt) {
    for (const m of this.all) {
      m.poke = Math.max(0, m.poke - dt * 1.5);
      const r = m.run;
      if (!r) continue;
      if ((r.wait -= dt) > 0) continue;
      let i = 0;
      while (i < r.points.length - 2 && r.at[i + 1] <= r.d) i++;
      const free = this.clear(m, r, i);
      let want = Math.min(r.top, Math.sqrt(2 * PUSH * Math.max(0, free - r.d)));
      for (let k = i + 1; k < r.points.length && r.at[k - 1] - r.d < 160; k++) if (r.points[k].jump) { const slow = (r.at[k] - r.at[k - 1]) / (0.3 + Math.abs(r.points[k].z - r.points[k - 1].z) * 0.008); want = Math.min(want, Math.sqrt(slow * slow + 2 * PUSH * Math.max(0, r.at[k - 1] - r.d))); }
      r.v += Math.max(-PUSH * 2 * dt, Math.min(PUSH * dt, want - r.v));
      r.d = Math.min(free, r.d + r.v * dt);
      if (free - r.d < 0.02) { r.d = free; r.v = 0; }
      r.held = r.v < 1 && free < r.at.at(-1) ? r.held + dt : 0;
      while (i < r.points.length - 2 && r.at[i + 1] <= r.d) i++;
      const a = r.points[i], b = r.points[i + 1], k = Math.max(0, Math.min(1, (r.d - r.at[i]) / (r.at[i + 1] - r.at[i]))), jog = Math.min(1, r.v / 60);
      m.at3 = leg(a, b, k);
      m.home = a.home ?? b.home; m.lane = undefined; m.way = 0;
      if (m.home) { const [p, q] = [a.home ? a.step : -1, b.home ? b.step : -1]; m.step = Math.max(-0.5, k === 0 ? p : k === 1 ? q : Math.floor(Math.min(p, q)) + 0.5); }
      else { m.lane = a.s + (b.s - a.s) * k; m.way = b.way; }
      m.phase = (m.phase ?? 0) + r.v * dt / 15;
      if (r.v > 2) { const dx = b.x - a.x, dy = b.y - a.y; m.dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 0 : 2) : dy > 0 ? 1 : 3; }
      const to = [m.at3[0], m.at3[1], m.at3[2] + (b.jump ? 0 : Math.abs(Math.sin(m.phase * Math.PI)) * 5 * jog)];
      [m.x, m.y] = [m.x, m.y].map((v, n) => { const [p, q] = glide(v, m.pull[n], to[n], b.jump ? 0.02 : 0.05, dt); m.pull[n] = q; return p; });  // corners of the way become curves
      m.z = b.jump ? to[2] : m.z + (to[2] - m.z) * (1 - Math.exp(-dt * 40));
      if (r.d === r.at.at(-1) && Math.hypot(m.x - m.goal.x, m.y - m.goal.y) < 0.4) this.land(m);
    }
  }

  draw() { for (const m of this.all) if (m.goal) this.one(m); }
  one(m) {
    const s = this.s, t = s.t + m.i * 0.83, g = m.goal, night = s.night > 0.6 && !s.party, dt = s.dt ?? 0;
    let mood = t % 3.9 < 0.14 ? "blink" : "smile", pose = "n", dir = m.dir, [x, y, z] = [m.x, m.y, m.z], own = null;
    if (m.run) pose = m.run.v < 4 ? "n" : Math.floor((m.phase ?? 0) * 2) % 2 ? "a" : "b";
    else if (g.mode === "work") {
      const st = s.st[g.id];
      if (st.on > 0.4) { own = DESKS[g.id][4](st.age); pose = own[3]; if (pose === "u" && mood === "smile") mood = "glad"; }
    } else if (g.mode === "cheer") {
      const wild = s.party && !s.party.done;
      if (s.open > 0.5) { z += hop(t, wild ? 1.1 : 0.28, wild ? 13 : 5); pose = wild || z > m.z + 1 ? "u" : "n"; mood = "glad"; } else mood = "oh";
    } else if (g.mode === "shrug") { const up = t % 4.4 < 2.2; pose = up ? "h" : "n"; z += up ? 1 : 0; mood = "oh"; }
    else if (g.mode === "greet") { const q = (t + m.i * 1.1) % 6; pose = q < 1.2 ? "u" : z > 2 ? (Math.floor(t * 1.6) % 2 ? "s" : "t") : "n"; if (q < 1.2) { z += hop(q, 1 / 2.4 * 2, 4); mood = "glad"; } }  // they wave to whoever came
    else if (g.mode === "sad") { mood = t % 3.9 < 0.14 ? "blink" : "sad"; }
    else if (g.mode === "fish") this.angler(m, t, (p, q, r) => { pose = p; mood = q ?? mood; z += r; });
    else {  // they sit and swing their legs, at night they sleep
      pose = Math.floor(t * 1.6) % 2 && !night ? "t" : "s";
      if (night) { mood = "sleep"; this.snore(m, t); }
    }
    // Work starts and ends without a jerk: its movement grows from zero and dies away
    m.warm = own ? Math.min(1, m.warm + dt * 4) : 0;
    if (own) m.shift = own.slice(0, 3).map((v) => v * m.warm); else m.shift = m.shift.map((v) => v * Math.exp(-dt * 14));
    x += m.shift[0]; y += m.shift[1]; z += m.shift[2];
    if (s.gasp > 0 && !m.run && m.kind === "polygon") { mood = "oh"; pose = "u"; z += Math.abs(Math.sin(s.gasp * 7)) * 10; }  // the bug came out: a surprise
    if (m.poke > 0) { z += Math.sin(m.poke * Math.PI) * 15; mood = "glad"; pose = "u"; }
    if (m.z < 3 && g.mode !== "fish") s.decal("shade", x, y, 0, 0.3);
    s.s(`mate:${m.kind}:${dir}:${mood}:${pose}`, x, y, z);
    m.at = s.spot(x + 6, y + 6, z + 8);
    if (s.night > 0.4) s.light(x + 6, y + 6, z + 8, 24, "#ffe3b0", 0.55);
  }
  snore(m, t) { for (const k of [0, 0.5]) { const q = (t * 0.35 + k) % 1; this.s.s(`cube:sky:${q > 0.5 ? 3 : 2}`, m.x + 9 + q * 6, m.y + 2 - q * 6, m.z + 17 + q * 14, 0.9 * (1 - q)); } }
  angler(m, t, set) {  // a bite every twelve seconds: the fish flies over the rod back into the water
    const s = this.s, q = t % 12, bite = q > 9.6 && q < 10.2, up = q >= 10.2 && q < 11.3, k = (q - 10.2) / 1.1;
    s.s("rod", m.x + 12, m.y + 4, m.z + 5 + (up ? 5 : 0));
    if (!up) s.s("float", m.x + 26, m.y + 3, -3 + (bite ? -1 : 0) + wave(t, 0.4));
    else s.s(`fish:${k < 0.5 ? "u" : "d"}`, m.x + 26 + k * 8, m.y + 3 + k * 26, -3 + Math.sin(k * Math.PI) * 34);
    if (up && !m.wet) { m.wet = true; s.splash(m.x + 27, m.y + 4); }
    if (!up && m.wet) { m.wet = false; if (q >= 11.3) s.splash(m.x + 34, m.y + 29); }
    set(up ? "u" : Math.floor(t * 1.2) % 2 ? "t" : "s", up ? "glad" : bite ? "oh" : null, up ? 5 : 0);
  }
  tap([px, py]) {  // a click on a helper
    const u = this.s.u, m = this.all.findLast((i) => i.at && Math.abs(px - i.at[0]) < 13 * u && Math.abs(py - i.at[1]) < 14 * u);
    if (m) m.poke = 1;
    return m;
  }
}
