// The scene on the canvas: camera, cart with the parcel, celebration, particles, light, clicks. The state comes from #world-state.
// A frame: everything that moves puts itself into the list of nodes with its own box, the list is ordered by the boxes, and only then it is painted.
"use strict";
import { COLOR, bake, css, flat, rgb, sheet } from "./world-blocks.js";
import { arrange, covers, hull, shift } from "./world-order.js";
import { ORDER, PARTS, ease, glide, live } from "./world-stations.js";
import { LAWN, PALLET, START, STEP, WAIT, look, onRails, place, repaint, roll } from "./world-places.js";
import { Sky } from "./world-sky.js";
import { Digger } from "./world-dig.js";
import { Mates } from "./world-mates.js";
import { Ears } from "./world-sound.js";

const calm = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const HALF = 1000 / 30, QUIET = 1000 / 12;  // milliseconds between frames: movement takes every frame of the screen, on a slow computer every other one; smoke, water and clouds are fine with the second
const RIDE = 5;  // the cart: cells per second
const EMPTY = { key: "", launch: "", pack: "", stations: {}, harnesses: 0, kits: 0, waiting: 0, finds: 0, end: "", idle: false, head: "", crew: {} };
const NIGHT = [136, 142, 200], DUSK = [255, 196, 170], DAY = [255, 255, 255];

const TREMBLE = 1.1, PARTY = 9;  // celebration: how long the chest trembles and how long it all lasts, seconds
const BURSTS = [["#ffd36b", "#fff6dc"], ["#3fe08f", "#c9ffe2"], ["#7cc0f2", "#e6f6ff"], ["#ff958b", "#ffe1dc"], ["#c3a4ef", "#f3ebff"]];
const PLAIN = ["red", "yellow", "blue", "green", "violet", "ochre", "teal", "pink", "lime"];

const atlases = new Map();
class Atlas {  // moving parts are baked once for each size of a point
  constructor(u) { this.u = u; this.map = new Map(); }
  get(name) {
    let art = this.map.get(name);
    if (!art) {
      const [part, ...args] = name.split(":");
      if (part === "sign") { const c = flat(args[0], this.u); art = { c, x: c.width / 2, y: c.height, hull: hull(-5, -5, 0, 10, 10, 16) }; } else art = bake(PARTS[part](...args), this.u);
      this.map.set(name, art);
    }
    return art;
  }
}
const atlasFor = (u) => atlases.get(u) ?? atlases.set(u, new Atlas(u)).get(u);

const glows = new Map();
function glow(color) {  // a stepped spot of light
  if (!glows.has(color)) {
    const c = sheet(32, 32), g = c.getContext("2d"), v = rgb(COLOR[color] ?? color), image = g.createImageData(32, 32);
    for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
      const d = Math.hypot(x - 15.5, y - 15.5) / 16, step = Math.ceil(Math.max(0, 1 - d) * 8) / 8, a = Math.min(1, step * step * 1.5);
      image.data.set([v[0], v[1], v[2], a * 255], (y * 32 + x) * 4);
    }
    g.putImageData(image, 0, 0);
    glows.set(color, c);
  }
  return glows.get(color);
}

export class Scene {
  constructor(host, kind) {
    this.host = host; this.kind = kind;
    this.canvas = document.createElement("canvas");
    this.canvas.setAttribute("aria-hidden", "true");
    Object.assign(this.canvas.style, { position: "absolute", inset: "0", width: "100%", height: "100%", display: "block" });
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    if (host.clientHeight < 40) host.style.height = "320px";
    host.prepend(this.canvas);
    this.screen = this.canvas.getContext("2d", { alpha: false });
    this.world = document.createElement("canvas"); this.g = this.world.getContext("2d");
    this.dim = document.createElement("canvas"); this.mask = document.createElement("canvas");
    this.t = 0; this.last = 0; this.night = this.wantNight = document.documentElement.dataset.theme === "dark" ? 1 : 0;
    this.state = EMPTY; this.cart = WAIT; this.speed = null; this.nodes = []; this.grid = 1; this.parts = []; this.sparks = []; this.lights = []; this.halos = [];
    this.st = Object.fromEntries(ORDER.map((id) => [id, { state: "ahead", on: 0, age: 0 }]));
    this.cam = null; this.visible = true; this.held = false; this.party = null; this.open = 0; this.bump = 9; this.fade = 1; this.quake = 0; this.gasp = 0; this.hatch = 99; this.look = 0; this.tour = { at: 0, way: 1 }; this.jolts = {}; this.flashes = []; this.slow = false; this.lively = 0; this.resting = false;
    this.dig = new Digger(this); this.mates = new Mates(this); this.ears = new Ears(this);
    this.stats = { frames: 0, ms: 0, worst: 0, builds: 0 };
    this.watch();
  }

  get crew() { return this.island || this.kind === "login"; }  // where the helpers live
  get island() { return this.kind === "launch" || this.kind === "home"; }

  watch() {
    this.stop = new AbortController();
    const signal = this.stop.signal, opt = { signal, passive: true };
    this.sizes = new ResizeObserver((e) => {
      const d = e[0].devicePixelContentBoxSize?.[0], ratio = devicePixelRatio || 1;
      const pick = (told, side) => { const own = Math.round(side * ratio); return told && Math.abs(told - own) <= 2 ? told : own; };  // the exact size is taken only when it looks true
      this.resize(pick(d?.inlineSize, this.canvas.clientWidth), pick(d?.blockSize, this.canvas.clientHeight));
    });
    try { this.sizes.observe(this.canvas, { box: "device-pixel-content-box" }); } catch { this.sizes.observe(this.canvas); }  // not all browsers know this kind of size
    this.eye = new IntersectionObserver((e) => { this.visible = e[e.length - 1].isIntersecting; if (!this.visible) window.FuzzSound?.hush(true); this.wake(); });
    this.eye.observe(this.host);
    this.theme = new MutationObserver(() => { this.wantNight = document.documentElement.dataset.theme === "dark" ? 1 : 0; this.stir(); });
    this.theme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    document.addEventListener("visibilitychange", () => this.wake(), opt);
    calm.addEventListener("change", () => this.wake(), opt);
    const ours = (e) => !e.target.closest("a,button,input,select,textarea,label,summary");
    let was = "";  // the browser repeats the event for a pointer that stands still when the page under it changes
    this.host.addEventListener("pointermove", (e) => { this.point = e.pointerType === "mouse" && ours(e) ? this.locate(e) : null; const at = `${e.clientX},${e.clientY}`; if (this.point && at !== was) this.stir(); was = at; }, opt);
    this.host.addEventListener("pointerdown", (e) => { this.mouse = e.pointerType === "mouse"; if (this.mouse && e.button === 0 && ours(e)) { this.press = 0; this.point = this.locate(e); this.knock(this.point); } }, opt);  // the mouse button may be held down
    for (const end of ["pointerup", "pointercancel", "blur"]) addEventListener(end, () => { this.press = null; }, opt);
    this.host.addEventListener("pointerleave", () => { this.point = this.press = null; this.stir(); }, opt);
    this.host.addEventListener("click", (e) => { if (!this.mouse && ours(e)) this.knock(this.locate(e)); }, opt);
  }
  destroy() {
    this.stop.abort(); this.sizes.disconnect(); this.eye.disconnect(); this.theme.disconnect();
    cancelAnimationFrame(this.raf); clearTimeout(this.timer); this.raf = this.timer = 0; this.dead = true; this.canvas.remove();
  }

  // ── Size: a whole number of screen points in a texture point ──
  resize(w, h) {
    if (w < 2 || h < 2 || (w === this.W && h === this.H)) return;
    this.W = w; this.H = h;
    this.canvas.width = w; this.canvas.height = h;
    const ratio = devicePixelRatio || 1, near = Math.max(2, Math.round(2 * ratio));
    const isle = w / ratio >= 960 ? Math.min(h / 140, w / 230, near) : Math.max(Math.min(w / 800, h / 190), Math.min(ratio, h / 150)), fit = { launch: isle, home: isle, login: Math.min(w / 215, h / 215, near + 1), empty: Math.min(w / 130, h / 130, near + 1), error: Math.min(w / 200, h / 140, near + 1) }[this.kind] ?? 2;
    let d = Math.max(1, Math.floor(fit));
    if (d > 3) d -= d % 2;
    this.u = d % 2 ? 1 : 2; this.k = d / this.u;
    this.w = Math.ceil(w / this.k); this.h = Math.ceil(h / this.k);
    for (const c of [this.world, this.mask]) { c.width = this.w; c.height = this.h; }
    this.dim.width = Math.ceil(this.w / this.u / 2); this.dim.height = Math.ceil(this.h / this.u / 2);
    this.atlas = atlasFor(this.u);
    if (this.map?.u !== this.u) { this.map = place({ launch: "island", home: "island", login: "cottage", empty: "lonely", error: "mine" }[this.kind] ?? "island", this.u); this.sky = new Sky(this.u, this.kind); this.stats.builds++; this.dig = new Digger(this); this.tint(); if (this.crew) this.mates.send(true); }
    this.sky.top = Math.max(12, Math.round(25 * ratio / d));  // top of the sun and the moon: below the fringe of the header
    this.cam = null; this.sun = this.sunny = undefined; this.screen.imageSmoothingEnabled = false;
    this.aim(1);
    if (this.held || calm.matches) this.still(); else { this.draw(); this.wake(); }
  }

  // ── State ──
  apply(next) {
    const first = !this.known, old = this.state;
    this.known = true; this.state = next;
    if (!this.island) return;
    const fresh = first || next.launch !== old.launch;
    for (const id of ORDER) {
      const s = this.st[id], v = next.stations[id] ?? "ahead";
      if (s.state === v) continue;
      if (!first && v === "done" && s.state === "now") this.cheer = id;
      s.state = v; s.age = first ? 2 : 0;
    }
    const goal = this.goal();
    this.tint();
    if (fresh || calm.matches) { this.cart = goal; this.speed = null; this.fade = 1; }
    else if (next.pack && next.pack !== old.pack) { this.fade = 0; this.cart = WAIT; this.speed = null; this.run(goal); }  // a new package starts from the platform
    else this.run(goal);
    this.won = next.end === "folder" && next.kits > 0;  // without kits there is nothing to celebrate: the chest is closed, the report lies on its lid
    if (this.won && (fresh || !this.party)) {
      const id = `fuzzkit-party-${next.launch}`;
      let seen = false;
      try { seen = !!sessionStorage.getItem(id); sessionStorage.setItem(id, "1"); } catch { /* reason: the storage is switched off, the celebration will simply be shown again */ }
      this.party = { age: first ? -0.6 : -1, done: seen || calm.matches, shots: 0, rockets: [] };
      this.open = this.party.done ? 1 : 0;
    }
    if (!this.won) { this.party = null; this.open = 0; }
    if (!next.finds) this.hatch = 99; else if (!fresh && next.finds > old.finds) this.hatch = 0;  // found while somebody is watching: show how the bug comes out
    this.ears.apply(old, next, fresh);
    if (this.map) this.mates.send(first || calm.matches);
    if (calm.matches) this.still(); else this.stir(3);  // stations change their look and sparks fly
  }
  active() {
    const s = this.state.stations, find = (v) => ORDER.findIndex((id) => s[id] === v);
    if (this.state.end === "folder") return 8;
    const head = ORDER.indexOf(this.state.head);  // the cart is at the first of the going steps
    if (head >= 0 && s[this.state.head] === "now") return head;
    const now = find("now");
    if (now >= 0) return now;
    const bad = find("failed");
    if (bad >= 0) return bad;
    return ORDER.findLastIndex((id) => s[id] === "done");
  }
  cartAt() { const [a, b] = onRails(this.cart); return [a * 16, b * 16]; }
  goal() { const i = this.active(); return i < 0 ? WAIT : START + STEP * i; }
  run(goal) {  // a new goal on the way does not stop the cart: it goes on from the speed it has
    const far = Math.abs(goal - this.cart);
    if (far > 0.01 || this.speed) this.speed = { v: this.speed?.v ?? 0, goal, top: RIDE + Math.max(0, far - STEP) * 0.18 };
  }
  ride(dt) {
    const { goal } = this.speed;
    if (!roll(this, dt)) return;
    this.speed = null; this.bump = 0; this.stir(1.5);
    const [x, y] = onRails(goal);
    for (const [a, b] of [[17, 4], [17, 12], [4, 17], [12, 17]]) this.crumb([x * 16 + a, y * 16 + b, 2], ["grey", "cream", "wood"], 6, 18, [a > 16 ? 9 : 0, b > 16 ? 9 : 0], 2);
  }
  tint() {  // a skipped station loses its colours
    const m = this.map;
    if (!m?.grey) return;
    const changed = m.pieces.filter((p) => p.house && (this.st[p.house].state === "skipped") !== m.grey.has(p.house));
    for (const p of changed) if (this.st[p.house].state === "skipped") m.grey.add(p.house);
    for (const p of changed) if (this.st[p.house].state !== "skipped") m.grey.delete(p.house);
    repaint(m, changed);
  }

  // ── Time ──
  stir(seconds = 1) {  // something has happened: this many seconds of smooth movement, starting now and not after the rest
    this.lively = Math.max(this.lively, seconds);
    if (this.resting) { clearTimeout(this.timer); this.timer = 0; this.resting = false; }
    this.wake();
  }
  wake() {
    if (this.dead || this.raf || this.timer) return;
    if (this.held || !this.map) return;  // tick checks for a hidden tab and for reduced motion
    this.last = 0;
    this.raf = requestAnimationFrame((n) => this.tick(n));
  }
  tick(now) {
    this.raf = 0;
    if (!this.host.isConnected) { this.destroy(); return; }
    if (this.held || document.hidden || !this.visible || calm.matches) { if (calm.matches) this.still(); return; }
    // The gap is a little shorter than the frame it waits for: screens have 60, 75, 120 or 144 frames a second
    const hurry = this.hurry(), gap = !hurry ? QUIET - 4 : this.slow ? 22 : 12;
    if (this.last && now - this.last < gap) { this.raf = requestAnimationFrame((n) => this.tick(n)); return; }
    const from = performance.now();
    this.raf = -1;  // a cart that arrives calls stir: the next frame is asked for once, below
    try {
      this.step(this.last ? Math.min(hurry ? 0.05 : 0.1, (now - this.last) / 1000) : 0);  // after a stop the world does not jump
      this.last = now;
      this.draw();
    } finally { this.raf = 0; }
    if (this.dead) return;
    const ms = performance.now() - from;
    this.stats.frames++; this.stats.ms += ms; this.stats.worst = Math.max(this.stats.worst, ms);
    this.load = (this.load ?? 4) * 0.95 + ms * 0.05;
    this.slow = this.load > (this.slow ? 5 : 9);  // a slow computer: half the frames
    const nap = Math.max(!hurry ? QUIET - 10 - ms : this.slow ? HALF - 10 - ms : 0, this.load > 22 ? this.load : 0);
    this.resting = !hurry && nap > 0 && !this.lively;
    if (nap > 0) this.timer = setTimeout(() => { this.timer = 0; this.resting = false; this.raf = requestAnimationFrame((n) => this.tick(n)); }, nap);  // the page sleeps between frames
    else this.raf = requestAnimationFrame((n) => this.tick(n));
  }
  hurry() {  // something moves fast enough to need every frame of the screen. Particles do not count: the open chest and the torches throw them all the time, and those of an event live within its stir
    return !!(this.lively || this.speed || this.hatch < 5 || this.dig.moves() || Math.abs(this.night - this.wantNight) > 0.001 || (this.party && !this.party.done) || this.mates.all.some((m) => m.run) || Object.keys(this.state.crew).length || Math.hypot(this.cam?.vx ?? 0, this.cam?.vy ?? 0) > 40);
  }
  still() {  // no movement: show where everything has come to
    if (!this.map) return;
    this.night = this.wantNight; this.cart = this.goal(); this.speed = null; this.fade = 1; this.parts = []; this.sparks = []; this.hatch = 99; if (this.crew) this.mates.send(true);
    for (const id of ORDER) { const s = this.st[id]; s.wait = !this.state.crew[id]; s.on = this.state.crew[id] ? 1 : 0; if (calm.matches) s.age = 2.6; }
    if (this.won && (calm.matches || !this.party || this.party.done)) this.open = 1;
    this.aim(1);
    this.draw();
  }
  step(dt) {
    this.t += dt; this.dt = dt; this.bump += dt; this.lively = Math.max(0, this.lively - dt);
    this.quake = Math.max(0, this.quake - dt); this.gasp = Math.max(0, this.gasp - dt); this.hatch += dt;
    const feast = this.party && !this.party.done, want = Math.max(this.wantNight, feast && this.party.age > -0.5 && this.party.age < PARTY - 1.5 ? 0.72 : 0), pace = dt / (feast ? 2 : 3.5);  // it gets dark for the fireworks: by day they are hardly seen
    this.night += clamp(want - this.night, -pace, pace);
    if (this.speed) this.ride(dt);
    this.fade = Math.min(1, this.fade + dt * 1.6);
    for (const id of ORDER) {
      const s = this.st[id], at = START + STEP * ORDER.indexOf(id);
      s.age += dt;
      const work = !!this.state.crew[id] && (ORDER[this.active()] !== id || Math.abs(this.cart - at) < 0.05);  // the cart goes to the first step, other stations do not wait for it
      s.wait = !this.state.crew[id];
      if (s.state === "now" && !work && s.on === 0) s.age = 0;
      s.on = clamp(s.on + (work ? dt * 1.8 : -dt * 2.5), 0, 1);
    }
    if (this.cheer) { const h = this.map.stations.find((s) => s.id === this.cheer); this.cheer = null; if (h) for (let i = 0; i < 16; i++) this.spark([h.x + 43, h.y + 1, 24], ["#3fe08f", "#b8ffd9", "#ffd36b"], 26); }
    if (feast) this.celebrate(dt);
    if (this.press != null && this.point && (this.press += dt) > 0.24) { this.press = 0; this.knock(this.point); }
    this.dig.step(dt); this.mates.step(dt); this.wild(dt); this.ears.step(dt);
    for (const id in this.jolts) if ((this.jolts[id] -= dt) <= 0) delete this.jolts[id];
    this.stand = this.parts.length ? this.solids() : [];
    for (const p of this.parts) { p.age += dt; p.vz -= p.g * dt; if (p.g > 0) this.fly(p, dt); else { p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; } }
    for (const p of this.sparks) { p.age += dt; if (p.drag) { const q = Math.exp(-p.drag * dt); p.vx *= q; p.vy *= q; p.vz *= q; } p.vz -= p.g * dt; if (p.z < -3 && p.vz < 0 && !p.far) p.age = p.long; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
    this.parts = this.parts.filter((p) => p.age < p.long); this.sparks = this.sparks.filter((p) => p.age < p.long);
    this.aim(dt);
  }

  solids() {  // moving things that cubes bounce off: [x, y, size x, size y, height]
    const [a, b] = this.cartAt(), out = this.island ? [[a - 1, b - 1, 18, 18, 14]] : [];
    if (this.party) { const h = this.map.stations[8]; out.push([h.x + 10, h.y + 13, 28, 22, 26], [h.x + 10, h.y + 6, 28, 8, 48]); }
    if (!["ahead", "skipped"].includes(this.st.unpack.state)) { const h = this.map.stations?.[0]; if (h) out.push([h.x + 15, h.y + 15, 16, 16, 14]); }
    if (this.island) { const h = this.map.stations[5]; out.push([h.x + 24, h.y + 5, 16, 17, 21]); }
    if (this.crew) for (const m of this.mates.all) out.push([m.x - 3, m.y - 3, 18, 18, m.z + 30]);
    if (this.island) { if (this.state.kits) out.push([30 * 16, -31 * 16 - 68, 16, 84, 24]); if (this.state.harnesses) out.push([PALLET[0], PALLET[1], 40, 40, 12]); }
    return out;
  }
  top(x, y, s, inside = false) {  // the highest thing under a cube with side s
    const f = this.map.field;
    let h = inside ? 0 : Math.max(f.at(x, y), f.at(x + s, y), f.at(x, y + s), f.at(x + s, y + s));
    for (const [a, b, w, d, z] of this.stand) if (x < a + w && x + s > a && y < b + d && y + s > b && z > h) h = z;
    return h;
  }
  fly(p, dt) {  // a cube bounces off the ground, walls and roofs, and splashes in the water
    p.s ??= +p.art.split(":")[2];
    const x = p.x + p.vx * dt, y = p.y + p.vy * dt, z = p.z + p.vz * dt;
    let h = this.top(x, y, p.s);
    if (this.stand.some(([a, b, w, d, top]) => p.x < a + w && p.x + p.s > a && p.y < b + d && p.y + p.s > b && p.z < top - 3 && p.age > 0.04)) { p.age = p.long; return; }  // somebody came to this place
    p.in = p.in !== false && h > z + 2 && p.z >= 0;  // born under a roof: only the moving things stop it until it comes out
    if (p.in) h = this.top(x, y, p.s, true);
    if (h <= z) { p.x = x; p.y = y; p.z = z; return; }
    if (h < 0 && this.map.pool.has(`${Math.floor(x / 16)},${Math.floor(y / 16)}`)) { p.age = p.long; this.splash(x, y); return; }
    if (p.z >= h - 1) { p.x = x; p.y = y; p.z = h; p.vz *= -0.45; p.vx *= 0.7; p.vy *= 0.7; } else { p.z = z; p.vx *= -0.4; p.vy *= -0.4; if (z < 0 && z < h) p.age = p.long; }
  }
  splash(x, y) { for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28; this.sparks.push({ x, y, z: -2, vx: Math.cos(a) * 13, vy: Math.sin(a) * 13, vz: 26 + Math.random() * 30, g: 120, age: 0, long: 0.5 + Math.random() * 0.25, c: ["#e6f6ff", "#8fd0f7", "#ffffff"][i % 3], s: 1 + (i % 2) }); } }
  jolt(id) { this.jolts[id] = 0.35; if (id === "folder" && this.open > 0.6) this.fountain(8, 60); }

  // ── Celebration: the chest trembles, the lid flies off, a fountain of cubes and fireworks in the sky behind the island ──
  fountain(count, up) {
    const h = this.map.stations[8];
    for (let i = 0; i < count && this.parts.length < 420; i++) {
      const a = Math.random() * 6.28, v = 12 + Math.random() * 40;
      this.parts.push({ age: 0, x: h.x + 24, y: h.y + 24, z: 28, vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: up + Math.random() * 46, g: 120, long: 3.2, art: `cube:${PLAIN[Math.floor(Math.random() * 9)]}:${5 + Math.floor(Math.random() * 4)}` });
    }
  }
  celebrate(dt) {
    if (this.speed) return;  // let the cart arrive first
    const p = this.party, was = p.age, force = 0.45 + 0.55 * Math.min(1, this.state.kits / 4), age = (p.age += dt) - TREMBLE;  // the more kits, the higher the fountain
    if (age < 0) return;
    this.open = clamp(age / 0.16, 0, 1);
    if (was < TREMBLE) { this.quake = 0.45; this.fountain(Math.round(46 * force), 84); }
    if (age < 5) { p.more = (p.more ?? 0) + dt * 72 * force; const n = Math.floor(p.more); p.more -= n; this.fountain(n, 60 + 30 * force); }
    if (age > 1.5 && !p.flyer) p.flyer = 0.001;
    if (p.flyer) p.flyer += dt;
    for (; p.shots < 13 && age > 0.35 + p.shots * 0.46; p.shots++) p.rockets.push({ x: this.clearing(p.shots), y: this.h * (0.09 + 0.12 * ((p.shots * 0.618) % 1)), t: 0, c: BURSTS[p.shots % 5], cube: p.shots % 3 === 1 });
    for (const r of p.rockets) {
      const side = { pan: r.x / this.w * 1.6 - 0.8 };
      if (!r.t) this.sound("rocket", null, side);
      r.t += dt / 0.55;
      const [x, y, z] = this.lift(r.x, r.y + (1 - Math.min(1, r.t)) ** 2 * this.h * 0.55);
      if (r.t < 1) { for (const i of [0, 1, 2]) this.sparks.push({ far: true, x: x + i - 1, y, z: z - i * 3, vx: (Math.random() - 0.5) * 8, vy: 0, vz: -20, g: 10, age: 0, long: 0.35, c: i ? "#ffd36b" : "#ffffff", s: 2 }); continue; }
      r.done = true;
      this.sound("boom", null, side);
      this.flashes.push({ x, y, z, age: 0, c: r.c[0] });
      for (let i = 0; i < 108; i++) {  // the air slows the sparks down and the flower stands still; every third one makes a cube
        let [a, v] = [Math.random() * 6.283, 165 * Math.sqrt(0.05 + Math.random() * 0.95)], across = Math.cos(a) * v, up = Math.sin(a) * v;
        if (r.cube) { const side = i % 9, q = (i / 9 | 0) / 12, at = (k) => [Math.sin(k * 1.0472) * 128, Math.cos(k * 1.0472) * 128], [from, to] = side < 6 ? [at(side), at(side + 1)] : [[0, 0], at((side - 6) * 2 + 1)]; across = from[0] + (to[0] - from[0]) * q; up = from[1] + (to[1] - from[1]) * q; v = side < 6 ? 0 : 160; }
        this.sparks.push({ far: true, x, y, z, vx: across / 2, vy: -across / 2, vz: up, g: 15, drag: 2.6, age: 0, long: (r.cube ? 1.7 : 1.1) + Math.random() * 0.8, c: r.c[v > 105 ? 0 : 1], s: 2 + (i % 3) });
      }
    }
    p.rockets = p.rockets.filter((r) => !r.done);
    if (p.age > PARTY) { p.done = true; this.stir(2); }  // the last cubes are still falling
  }
  clearing(shot) {  // fireworks are behind the island: of three places take the one with more sky
    const { roofs: { from, top } } = this.map, u = this.u, places = [0, 0.33, 0.66].map((v) => this.w * (0.08 + 0.84 * ((shot * 0.382 + 0.15 + v) % 1)));
    const sky = (x) => { let low = 999; for (let q = -40; q <= 40; q += 8) low = Math.min(low, top[Math.floor(((x + this.dx) / u + q - from) / 4)] ?? 999); return low; };
    return places.reduce((a, b) => (sky(b) > sky(a) + 12 ? b : a));
  }
  lift(sx, sy) { const h = this.map.stations[8], u = this.u, a = (sx + this.dx) / u, s = h.x + h.y + 48; return [(s + a) / 2, (s - a) / 2, s / 2 - (sy + this.dy) / u]; }  // a point of the screen is a place in the sky over the chest

  // A small thing for beauty: a fish in the lake
  wild(dt) {
    this.flashes = this.flashes.filter((f) => (f.age += dt) < 0.6);
    if (!this.island) return;
    const f = this.fish ??= { wait: 5 + Math.random() * 6 };
    if (f.wait > 0) {
      if ((f.wait -= dt) > 0) return;
      const list = [...this.map.pool.keys()].map((k) => k.split(",").map(Number)).filter(([x, y]) => [0, 1, 2].every((i) => this.map.pool.has(`${x},${y + i}`) && !this.map.dock.has(`${x},${y + i}`))), [x, y] = list[Math.floor(Math.random() * list.length)];
      Object.assign(f, { x: x * 16 + 6, y: y * 16 + 4, t: 0 }); this.splash(f.x, f.y);
    } else if ((f.t += dt) > 0.95) { this.splash(f.x, f.y + 18); f.wait = 6 + Math.random() * 9; }
  }

  aim(dt) {  // dt – seconds since the last frame, 1 – stand there at once
    const m = this.map;
    if (!m) return;
    const now = dt === 1, u = this.u, left = (m.view.x0 - 2) * 16 * u, right = (m.view.x1 + 2) * 16 * u;
    let x, y = -30 * u, busy = this.island && (this.active() >= 0 || this.state.pack);
    if (this.island) {
      const [a, b] = onRails(this.cart);
      x = (a - b) * 16 * u - (this.w > 500 * u ? 0 : 14 * u);
      y = Math.max(22 * u - this.h / 2, Math.min(-26 * u, this.h / 2 - 163 * u));  // whole roofs of the far stations, and the near rails are in the picture
      const side = !this.point ? 0 : this.point[0] < this.w * 0.1 ? -1 : this.point[0] > this.w * 0.9 ? 1 : 0; if (dt === 1) dt = 0;  // the pointer at the edge – look there
      if (busy) { this.look = side ? clamp(this.look + side * dt * 90 * u, -240 * u, 240 * u) : this.point ? this.look : this.look * Math.exp(-dt); x += this.look; }
      else {  // no launch: the camera slowly goes from the platform to the chest and back
        const q = this.tour;
        q.at += side ? side * dt * 0.16 : this.point || this.kind !== "home" ? 0 : q.way * dt / 60;
        if (q.at >= 1) { q.at = 1; q.way = -1; } else if (q.at <= 0) { q.at = 0; q.way = 1; }
        x = left + this.w / 2 + Math.max(0, right - left - this.w) * q.at;
      }
      if (this.w >= right - left) x = (left + right) / 2; else x = clamp(x, left + this.w / 2, right - this.w / 2);
    } else { x = ((m.view.x0 + m.view.x1) / 2) * 16 * u; y = { login: -26, empty: 4, error: -12 }[this.kind] * u; }
    if (!this.cam || now) { this.cam = { x, y, vx: 0, vy: 0 }; return; }
    const c = this.cam, most = 1100 * u / 2;
    [c.x, c.vx] = glide(c.x, c.vx, x, 0.42, dt, most); [c.y, c.vy] = glide(c.y, c.vy, y, 0.42, dt, most);
  }

  // ── What the stations use ──
  s(name, x, y, z, alpha = 1) { const art = this.atlas.get(name); this.put({ art, x: this.ox + x, y: this.oy + y, z: this.oz + z, alpha }); }
  decal(name, x, y, z, alpha = 1) { x += this.ox; y += this.oy; const art = this.atlas.get(name), h = art.hull; this.put({ art, x, y, z, alpha, hull: hull(x + h.x0, y + h.y0, z, h.x1 - h.x0, h.y1 - h.y0, 0) }); }  // lies on the ground: everything else is above it
  put(n) {  // into the list of this frame, unless it is out of the picture
    const h = n.hull ??= shift(n.art.hull, n.x, n.y, n.z), u = this.u;
    if (h.p1 * u < this.dx || h.p0 * u > this.dx + this.w || (h.x1 + h.y1) * u / 2 - h.z0 * u < this.dy || (h.x0 + h.y0) * u / 2 - h.z1 * u > this.dy + this.h) return;
    this.nodes.push(n);
  }
  group(fill) {  // several parts that move as one thing
    const from = this.nodes.length;
    fill();
    const own = this.nodes.splice(from);
    if (!own.length) return;
    const a = own.map((n) => n.hull), low = (k) => Math.min(...a.map((h) => h[k])), high = (k) => Math.max(...a.map((h) => h[k]));
    this.nodes.push({ own, hull: hull(low("x0"), low("y0"), low("z0"), high("x1") - low("x0"), high("y1") - low("y0"), high("z1") - low("z0")) });
  }
  strips(color, alpha) {  // a glowing frame around the station
    for (const [x, y, dx, dy] of [[-5, -5, 58, 5], [-5, 0, 5, 53], [49, 0, 4, 53], [0, 49, 49, 4]]) this.decal(`slab:${color}:${dx}:${dy}:1`, x, y, 0, alpha);
  }
  snap(v) { return Math.round(v * this.grid) / this.grid; }  // a whole point of the screen
  spot(x, y, z) { const u = this.u; return [this.snap((x - y) * u - this.dx), this.snap((x + y) * u / 2 - z * u - this.dy)]; }  // where this point of the world is on the screen
  spin(name, x, y, z, turn, alpha = 1) { this.put({ art: this.atlas.get(name), x: x - 4, y: y - 4, z, alpha, tall: 1, wide: 0.35 + 0.65 * Math.abs(Math.cos(turn)) }); }
  paint(n) {
    if (n.own) { for (const i of n.own) this.paint(i); return; }
    if (n.mode) this.g.globalCompositeOperation = n.mode;
    if (n.tall === undefined) this.stamp(n.art, n.x, n.y, n.z, n.alpha); else this.stretch(n.art, n.x, n.y, n.z, n.tall, n.wide, n.alpha);
    if (n.mode) this.g.globalCompositeOperation = "source-over";
  }
  stretch(art, x, y, z, tall, wide, alpha = 1) {  // a picture stretched from its bottom
    const [a, b] = this.spot(x, y, z), w = art.c.width, h = art.c.height;
    this.g.globalAlpha = alpha;
    this.g.drawImage(art.c, Math.round(a - art.x + w / 2 * (1 - wide)), Math.round(b - art.y + h * (1 - tall)), Math.max(1, Math.round(w * wide)), Math.max(1, Math.round(h * tall)));
    this.g.globalAlpha = 1;
  }
  stamp(art, x, y, z, alpha = 1) {
    const [a, b] = this.spot(x, y, z), px = a - art.x, py = b - art.y;
    if (px > this.w || py > this.h || px + art.c.width < 0 || py + art.c.height < 0) return;
    if (alpha < 1) this.g.globalAlpha = Math.max(0, alpha);
    this.g.drawImage(art.c, px, py);
    if (alpha < 1) this.g.globalAlpha = 1;
  }
  hidden(x, y, z) {  // something that stands still is between this point and the viewer
    for (let k = 1; k < 90; k++) if (this.map.field.at(x + k, y + k) > z + k) return true;
    return false;
  }
  light(x, y, z, radius, color, power = 1, halo = false) { this.lights.push([this.ox + x, this.oy + y, z, radius, color, power]); if (halo) this.halos.push(this.lights.at(-1)); }
  chance(perSecond) { return Math.random() < perSecond * (this.dt ?? 0); }
  push(p) { if (this.parts.length < 260) this.parts.push({ age: 0, ...p }); }
  crumb([x, y, z], colors, side, up, way = null, count = 1, big = 0) {
    for (let i = 0; i < count; i++) this.push({ x: this.ox + x, y: this.oy + y, z, vx: (Math.random() - 0.5) * side * 2 + (way?.[0] ?? 0), vy: (Math.random() - 0.5) * side * 2 + (way?.[1] ?? 0), vz: up * (0.5 + Math.random()), g: 90, long: 0.7 + Math.random() * 0.5, art: `cube:${colors[Math.floor(Math.random() * colors.length)]}:${2 + big + Math.floor(Math.random() * (2 + big))}` });
  }
  puff([x, y, z], kind, size) { this.push({ x: this.ox + x + Math.random() * 4, y: this.oy + y + Math.random() * 4, z, vx: 3 + Math.random() * 3, vy: -3 - Math.random() * 3, vz: 12 + Math.random() * 6, g: 0, long: 2.4, smoke: size, art: kind }); }
  spark([x, y, z], colors, up) { if (this.sparks.length < 900) this.sparks.push({ x: this.ox + x, y: this.oy + y, z, vx: (Math.random() - 0.5) * 30, vy: (Math.random() - 0.5) * 30, vz: up * (0.4 + Math.random()), g: 70, age: 0, long: 0.4 + Math.random() * 0.5, c: colors[Math.floor(Math.random() * colors.length)], s: 1 }); }
  rise([x, y, z], colors) { this.sparks.push({ x: this.ox + x, y: this.oy + y, z, vx: 1, vy: -1, vz: 13, g: 0, age: 0, long: 1.8, c: colors[Math.floor(Math.random() * colors.length)], s: 2 }); }

  // ── A frame ──
  draw() {
    const { map: m, u, k } = this;
    if (!m || !this.cam) return;
    const g = this.g = this.world.getContext("2d"), s = this.screen, n = ease(this.night), mine = this.kind === "error", apart = n > 0.01 || mine || this.dig.deep();
    this.grid = apart ? 1 : k;
    this.dx = this.snap(this.cam.x) - (this.w >> 1); this.dy = this.snap(this.cam.y + (this.quake > 0 ? Math.sin(this.t * 60) * this.quake * 6 * u : 0)) - (this.h >> 1); this.ox = this.oy = this.oz = 0;
    this.lights.length = this.halos.length = this.nodes.length = 0;
    // Everything that moves
    this.over = null;
    if (this.point && !calm.matches) this.mark();
    this.dig.ground();
    for (const i of m.trees) this.tree(i);
    if (this.island) this.life(m); else this.scenery(m);
    for (const [x, y, z, c] of m.lights) if (n > 0.3) this.light(x, y, z, 32, c, n * 0.62, true);
    for (const f of this.flashes) this.light(f.x, f.y, 10, 210, f.c, 0.8 * (1 - f.age / 0.6));
    for (const p of this.parts) {
      const left = 1 - p.age / p.long, name = p.smoke ? `${p.art}:${Math.max(2, Math.round(p.smoke * (0.6 + (1 - left) * 1.1)))}` : p.art;
      if (!p.smoke && p.z < -12) continue;
      if (p.z < 0 && [[0, 0], [p.s ?? 6, 0], [0, p.s ?? 6]].some(([a, b]) => this.hidden(p.x + a, p.y + b, p.z))) continue;  // under the island or behind it
      this.put({ art: this.atlas.get(name), x: p.x, y: p.y, z: p.z, alpha: p.smoke ? Math.min(0.85, left * 1.4) : Math.min(1, left * 4, p.z < 0 ? 1 + p.z / 12 : 1), loose: true });
    }
    this.dig.drops();
    // Whatever stands in front of the moving things is painted again after them
    const still = m.curtain.needed(this.nodes).map((p) => ({ art: look(m, p), x: 0, y: 0, z: 0, alpha: 1, hull: p.hull, off: m.off.has(p.sprig) })), list = arrange([...still, ...this.nodes]);
    // Far to near: the sky with all its clouds, the fireworks, the island, the light
    s.setTransform(k, 0, 0, k, 0, 0);
    this.sky.grid = k;
    if (mine) { s.fillStyle = "#0c0f16"; s.fillRect(0, 0, this.w, this.h); } else { this.sky.paint(s, this.w, this.h, this.night, this.t, this.cam, this.floor(), this.gap()); this.sky.drift(s, this.w, this.h, this.night, this.t, this.cam, true); this.sky.flock(s, this.atlas, this.w, this.h, this.t, this.night); }
    this.glitter(s, true);
    if (apart) { g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, this.w, this.h); } else this.g = s;  // by day there is nothing to darken: the world goes right to the screen
    this.stamp(m.back, 0, 0, 0);
    for (const f of m.waters) this.stamp(f[Math.floor(this.t * 5) & 3], 0, 0, 0);
    for (const i of list) if (!i.off) this.paint(i);
    this.g = g;
    if (apart) { if (n > 0.01 || mine) this.shadow(mine ? 0.75 + n * 0.25 : n); s.drawImage(this.world, 0, 0); }
    this.shine(s, n);
  }

  floor() {  // the colour of the page under the world: the sky ends with it, so there is no seam even at sunset
    if (!this.island) return null;
    if (this.night !== this.wantNight || this.paper?.night !== this.night) { const c = getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g)?.map(Number); this.paper = { night: this.night, c: c && (c[3] ?? 1) > 0.9 ? c.slice(0, 3) : null }; }
    return this.paper.c;
  }
  gap() {  // where the sky is free, so that the whole sun or moon is seen; looked for again when the camera has moved
    if (!this.island) return null;
    const { map: { roofs: { from, top } }, u } = this, need = this.sky.top + 28, half = 17, seat = Math.round(this.cam.x / u / 16);
    if (this.sunny?.seat !== seat || this.sunny.w !== this.w) {
      const w = this.w / u, x0 = this.cam.x / u - w / 2, y0 = this.cam.y / u - this.h / u / 2;
      let best = null;
      for (let x = half + 6; x < w - half - 6; x += 6) {
        let clear = 999;
        for (let q = x - half; q <= x + half; q += 4) clear = Math.min(clear, (top[Math.floor((x0 + q - from) / 4)] ?? 999) - y0);
        const score = Math.min(clear, need) * 12 - Math.abs(x - (this.sun ?? w * 0.2)) * 0.6 - Math.abs(x - w * 0.24) * 0.2;
        if (!best || score > best.score) best = { x, score };
      }
      this.sunny = { seat, w: this.w, x: best?.x ?? w * 0.2 };
    }
    if (this.sun === undefined || calm.matches) { this.sun = this.sunny.x; this.sunv = 0; } else [this.sun, this.sunv] = glide(this.sun, this.sunv, this.sunny.x, 1.1, this.dt || 0.001);
    return this.sun * u;
  }

  tree(i) {  // only the top: the trunk does not move
    const d = this.dig.treeOf(i), size = d ? this.dig.growth(d) : 1, art = this.atlas.get(`crown:${i.crown}`);
    if (size <= 0) return;
    if (size !== 1) { this.put({ art, x: i.x + 8, y: i.y + 8, z: i.z + 12, alpha: 1, tall: size, wide: size }); return; }
    const sway = (Math.sin(this.t * 0.9 + i.phase) * 1.1 + Math.sin(this.t * 0.37 + i.phase * 2)) / 4 + (d?.shake > 0 ? Math.sin(d.shake * 70) * 1.5 : 0);
    this.s(`crown:${i.crown}`, i.x + 8 + sway, i.y + 8 - sway, i.z + 12);
  }

  life(m) {  // the island: stations, cart, bugs, small chests
    const st = this.state;
    for (const i of m.houses) {
      const s = this.st[i.id], x = (i.x - i.y) * this.u - this.dx, hit = this.jolts[i.id], bad = s.state === "failed";
      if (x < -130 * this.u || x > this.w + 130 * this.u) continue;
      this.ox = i.x; this.oy = i.y; this.oz = 0;
      if (s.state === "now" || bad) { this.strips(bad ? "bad" : "yellow", s.wait ? 0.55 : 0.72 + 0.28 * Math.sin(this.t * 3.4)); this.light(48, 48, 4, 54, bad ? "#ff5a4d" : "#ffd36b", 0.7); }
      this.oz = hit ? Math.abs(Math.sin(hit * 27)) * 3 * hit / 0.35 : 0;
      const feast = this.party && !this.party.done;
      live(i.id, this, i.id === "folder" ? { ...s, age: feast ? this.t : s.age, open: this.open, tremble: feast && !this.speed && this.open === 0 ? clamp(this.party.age / TREMBLE, 0, 1) : 0, scroll: st.end === "folder" && !this.won } : i.id === "trial" && this.hatch < 4.6 ? { ...s, on: 0 } : s);  // while the bug comes out, the cannon is silent
      this.ox = this.oy = this.oz = 0;
    }
    // Ready harnesses on the pallet, up to nine
    if (st.harnesses) this.light(PALLET[0] + 20, PALLET[1] + 20, 14, 44, "#ffe08a", 0.6);
    for (let i = 0; i < Math.min(9, st.harnesses); i++) this.s("readyframe", PALLET[0] + 3 + (i % 3) * 12, PALLET[1] + 27 - Math.floor(i / 3) * 12, 2);
    for (let i = 0; i < Math.min(12, st.kits); i++) this.s("smallchest", 30 * 16 + 1, -31 * 16 + 3 - Math.floor(i / 2) * 14, 2 + (i % 2) * 11);
    // Who waits on the platform
    for (let i = 0; i < Math.min(5, st.waiting); i++) this.s("parcel", -112 + (i % 3) * 13, -29 + (i > 2 ? 13 : 0), 4);
    this.beam = this.open > 0;
    this.wagon();
    if (this.fish?.t >= 0 && !(this.fish.wait > 0)) { const k = this.fish.t / 0.95; this.s(`fish:${k < 0.5 ? "u" : "d"}`, this.fish.x, this.fish.y + k * 18, -4 + Math.sin(k * Math.PI) * 26); }
    this.beetles(st.finds);
    this.mates.draw();
    this.sign();
    this.mist(m);
  }

  sign() {  // the arrow of the current station or the stop sign: on the near side of the rails, so it hides neither the station nor the cart
    const a = this.active(), v = a < 0 ? "" : this.state.stations[ORDER[a]];
    if (this.state.end === "folder" || (a === 5 && this.hatch < 4.6) || (v !== "now" && v !== "failed")) return;
    const h = this.map.stations[a], s = this.st[ORDER[a]], up = (v === "failed" || s.wait ? 0 : Math.abs(Math.sin(this.t * 3.2)) * 6);  // nobody took the step – the arrow stands still
    this.s(v === "now" ? "sign:arrow" : "sign:alarm", h.x + 100, h.y + 100, 23 - up);
    this.light(h.x + 100, h.y + 100, 31 - up, 24, v === "now" ? "#ffe6a8" : "#ff8f84", 1);
  }

  wagon() {
    const [a, b] = onRails(this.cart), x = a * 16, y = b * 16, move = this.speed ? Math.abs(Math.sin(this.cart * 6.2832)) * Math.min(1, Math.abs(this.speed.v) / 4) * 0.8 : 0;
    this.hop = this.bump < 0.9 ? Math.abs(Math.sin(this.bump / 0.9 * Math.PI * 2)) * 11 * (1 - this.bump / 0.9) : this.speed ? 0 : Math.max(0, Math.sin(this.t * 1.3) * 30 - 28);
    this.group(() => {
      this.s("cart", x, y, 1 + move, this.fade);
      if (this.loaded) this.s("parcel", x + 2, y + 2, 7 + move + this.hop, this.fade);
      this.s("cartfront", x, y, 1 + move, this.fade);
    });
    if (this.speed && this.chance(14)) {  // dust from the rear wheels, on the side that is seen
      const back = Math.sign(this.speed.v), [p, q] = onRails(this.cart - back * 0.2), dx = a - p, dy = b - q;
      this.crumb(Math.abs(dx) > Math.abs(dy) ? [dx > 0 ? x : x + 14, y + 17, 1] : [x + 17, dy > 0 ? y : y + 14, 1], ["grey", "cream"], 3, 8, Math.abs(dx) > Math.abs(dy) ? [0, 5] : [5, 0]);
    }
    if (this.night > 0.4) this.light(x + 8, y + 8, 14, 26, "#ffd98a", 0.75);
  }

  beetles(finds) {  // bugs walk when there are findings, three at most, otherwise one sleeps on the grass
    const [cx, cy] = LAWN;
    this.bugs = [];
    if (!finds) {
      if (this.kind !== "home" || this.active() >= 0) return;
      this.s("bug:1:0:1", cx + 14, cy + 20, 0);
      for (const k of [0, 0.5]) { const q = (this.t * 0.4 + k) % 1; this.s(`cube:sky:${k ? 3 : 2}`, cx + 22 + q * 5, cy + 26 - q * 5, 9 + q * 13, 0.8 * (1 - q)); }
      return;
    }
    const born = this.hatch < 4.6;
    for (let i = 0; i < Math.min(3, finds) - (born ? 1 : 0); i++) this.beetle(cx, cy, (this.t * 0.2 + i * 2) % 6, i);
    if (born) this.birth(cx, cy);
  }
  beetle(cx, cy, k, i) {
    const leg = Math.floor(k), rest = clamp((k % 1) * 1.35, 0, 1), d = ease(rest) * 24, idle = rest === 1;
    const [x, y, dir] = [[d, 0, 0], [24 + d, 0, 0], [48, -d, 3], [48 - d, -24, 2], [24 - d, -24, 2], [0, d - 24, 1]][leg], jump = i === this.poked && this.poke > 0 ? Math.sin(this.poke * Math.PI) * 16 : idle ? Math.abs(Math.sin(this.t * 6)) * 2 : 0;
    if (i === this.poked && this.poke > 0) this.poke = Math.max(0, this.poke - (this.dt ?? 0) * 1.6);
    this.bugs.push([cx + x, cy + y]);
    this.s(`bug:${dir}:${idle ? 0 : Math.floor(this.t * 7) % 2}:${(this.t + i) % 3.7 < 0.14 ? 1 : 0}`, cx + x, cy + y, jump);
    this.light(cx + x + 9, cy + y + 9, 8, 20, "#f0b7d8", 0.6);
  }
  birth(cx, cy) {  // a scene of four seconds: the cube cracks, eyes look out of the hole, the bug jumps down and shakes itself
    const q = this.hatch, h = this.map.stations[5], x = h.x + 24, y = h.y + 6, z = 5, once = (at) => q >= at && q - (this.dt ?? 0) < at;
    const hole = () => { this.s("slab:black:12:1:11", x + 2, y + 16, z + 2); this.s("slab:plum:14:1:1", x + 1, y + 16, z + 1); };
    if (once(0.05) || once(0.5)) { this.jolt("trial"); this.crumb([x + 8, y + 18, z + 8], ["violet", "violet", "#c0a8f0"], 16, 30, [0, 14], 9, 1); }
    if (q < 1) { this.s(`crack:${1 + Math.min(3, Math.floor(q * 4))}`, x + Math.sin(q * 60), y, z); return; }
    if (once(1)) { this.gasp = 1.4; this.quake = 0.15; this.crumb([x + 8, y + 18, z + 8], ["violet", "violet", "#c0a8f0", "#e8d8f8"], 34, 60, [6, 26], 30, 1); }
    hole();
    if (q < 2.7) { const up = Math.min(1, (q - 1.1) * 3), look = Math.sin(q * 7) * 2; if (up > 0) { this.s("bugeyes", x + 4 + look, y + 17, z + up * 5); this.s("slab:yellow:2:1:2", x + 4 + look, y + 18, z + 6 + up * 5); this.s("slab:yellow:2:1:2", x + 9 + look, y + 18, z + 6 + up * 5); } return; }
    const k = clamp((q - 2.7) / 0.75, 0, 1), shake = q > 3.45 && q < 4.2 ? Math.sin(q * 50) * 2 : 0, to = [cx, cy];
    if (once(3.45)) this.crumb([to[0] + 8, to[1] + 8, 3], ["lime", "green", "violet"], 16, 20, null, 12, 1);
    this.s(`bug:1:${Math.floor(this.t * 9) % 2}:0`, x + (to[0] - x) * k + shake, y + 18 + (to[1] - y - 18) * k, z * (1 - k) + Math.sin(k * Math.PI) * 38);
  }

  mist(m) { for (const [x, y] of m.falls) if (this.chance(1.6)) this.push({ x: x * 16 + 17 + Math.random() * 3, y: y * 16 + 17 + Math.random() * 3, z: -72 - Math.random() * 14, vx: (Math.random() - 0.5) * 6, vy: (Math.random() - 0.5) * 6, vz: 3, g: 0, long: 1.8, smoke: 6, art: "puff" }); }

  scenery(m) {
    if (this.crew) this.mates.draw();
    if (m.windows && this.night > 0.35) for (const [name, x, y, z] of m.windows) { this.s(name, x, y, z); this.light(x + 8, y + 8, z + 6, 34, "#ffce6a", 1, true); }
    if (m.chimney && this.chance(3.2)) this.puff(m.chimney, "puff", 6);
    for (const [x, y, z] of m.torches ?? []) {
      this.s(`flame:${Math.floor(this.t * 7 + x) % 3 < 0 ? 0 : (Math.floor(this.t * 7) + 60 + (x & 3)) % 3}`, x, y, z);
      this.light(x + 2, y + 2, z, 120 + 5 * Math.sin(this.t * 9 + x), "#ff9f4a", 0.55); this.light(x + 2, y + 2, z, 14, "#ffb765", 1, true);
      if (this.chance(2)) this.spark([x + 1, y + 1, z + 4], ["#ffb14d"], 14);
    }
    if (this.kind === "error") {  // the bug looks out of the burrow and hides
      const q = this.t % 9, k = q < 1 ? ease(q) : q < 5.5 ? 1 : q < 6.2 ? 1 - ease((q - 5.5) / 0.7) : 0;
      this.s(`bug:1:0:${this.t % 2.6 < 0.14 ? 1 : 0}`, 19, -80 + 14 * k, 0);
      if (k < 0.2) this.s("bugeyes", 27, -65, 5);
      this.light(32, -58, 12, 30, "#ffcf9a", 0.35);
    }
    if (this.kind === "empty") {
      const q = this.t % 7, d = this.dig.holes.get("surprise"), size = this.dig.growth(d);
      if (d?.broken) {  // broken – and somebody slept inside
        const wake = clamp(d.broken * 2 - 1, 0, 1);
        if (size < 0.5) this.s(`bug:1:0:${wake < 1 || this.t % 2.4 < 0.14 ? 1 : 0}`, -6, -8, wake === 1 ? Math.abs(Math.sin(this.t * 5)) * 7 : 0);
        if (size > 0) this.put({ art: this.atlas.get("block:violetblock"), x: -8, y: -8, z: 0, alpha: 1, tall: size, wide: size });
      } else {
        this.s("block:violetblock", -8, -8, d?.shake > 0 ? d.shake * 8 : 0);
        if (d) this.s(`crack:${this.dig.level(d)}`, -8, -8, 0);
      }
      if (!d && q < 0.9 && this.chance(12)) this.crumb([0, 0, 17], ["violet", "white"], 8, 14);
      for (let i = 0; i < 3; i++) if (this.chance(0.7)) this.push({ x: -60, y: 40 - Math.random() * 90, z: 8 + Math.random() * 22, vx: 26, vy: -12, vz: 1, g: 0, long: 3.4, art: "cube:lime:2" });
    }
    this.mist(m);
  }

  shadow(n) {  // night: the world is multiplied by the map of light
    const d = this.dim, q = d.getContext("2d"), f = this.u * 2, base = n < 0.5 ? DAY.map((v, i) => v + (DUSK[i] - v) * n * 2) : DUSK.map((v, i) => v + (NIGHT[i] - v) * (n * 2 - 1));
    q.globalCompositeOperation = "source-over"; q.imageSmoothingEnabled = false;
    q.fillStyle = css(this.kind === "error" ? [70, 72, 94] : base); q.fillRect(0, 0, d.width, d.height);
    q.globalCompositeOperation = "lighter";
    for (const [x, y, z, r, c, p] of this.lights) {
      const u = this.u, px = ((x - y) * u - this.dx) / f, py = ((x + y) * u / 2 - z * u - this.dy) / f, w = r * u * 3.3 / f, h = w * 0.72;
      if (px < -w || py < -h || px > d.width + w || py > d.height + h) continue;
      q.globalAlpha = clamp(p * n, 0, 1);
      q.drawImage(glow(c), Math.round(px - w / 2), Math.round(py - h / 2), Math.round(w), Math.round(h));
    }
    q.globalAlpha = 1;
    const k = this.mask.getContext("2d");
    k.globalCompositeOperation = "copy"; k.imageSmoothingEnabled = false;
    k.drawImage(this.world, 0, 0);
    k.globalCompositeOperation = "source-in"; k.drawImage(d, 0, 0, d.width * f, d.height * f);  // the light only where the world is
    this.g.globalCompositeOperation = "multiply"; this.g.drawImage(this.mask, 0, 0);
    this.g.globalCompositeOperation = "source-over";
  }

  shine(s, n) {  // what shines by itself: halos, the beam of the chest, sparks
    const u = this.u, to = (x, y, z) => this.spot(x, y, z);
    if (this.halos.length) {
      s.globalCompositeOperation = "lighter";
      for (const [x, y, z, , c, p] of this.halos) { if (this.hidden(x, y, z)) continue; const [a, b] = to(x, y, z), r = 14 * u; s.globalAlpha = (0.2 + 0.25 * n) * Math.min(1, p); s.drawImage(glow(c), a - r, b - r, r * 2, r * 2); }
      s.globalCompositeOperation = "source-over"; s.globalAlpha = 1;
    }
    if (this.beam && this.open > 0.4) {
      const h = this.map.stations[8], [a, b] = to(h.x + 24, h.y + 24, 26), k = (this.open - 0.4) / 0.6, tall = b + 20 * u, pulse = 0.85 + 0.15 * Math.sin(this.t * 2.2), wide = this.party && !this.party.done ? 1.25 : 0.85;
      s.globalCompositeOperation = n > 0.5 ? "lighter" : "source-over";
      for (let y = 0; y < tall * k; y += 4 * u) {
        const fall = 1 - y / tall;
        for (const [half, alpha] of [[17, 0.26], [11, 0.34], [5, 0.55]]) { const q = Math.round(half * wide * (1 + y / tall * 0.5)) * u; s.fillStyle = `rgba(255,${half < 6 ? 246 : 224},${half < 6 ? 214 : 128},${(alpha * fall * pulse).toFixed(3)})`; s.fillRect(a - q, b - y, q * 2, 4 * u); }
      }
      s.globalCompositeOperation = "source-over";
      if (this.chance(9)) this.rise([h.x + 10 + Math.random() * 28, h.y + 10 + Math.random() * 28, 26], ["#ffd36b", "#fff6dc", "#ffe28f"]);
    }
    if (this.island && n > 0.6) for (let i = 0; i < 16; i++) {  // fireflies
      const q = this.t * 0.11 + i * 7.3, on = Math.sin(this.t * 1.7 + i * 2.1), [a, b] = [((i * 0.618) % 1) * this.w + Math.sin(q * 3) * 22 * u, this.h * (0.42 + 0.4 * ((i * 0.382) % 1)) + Math.sin(q * 5 + i) * 11 * u].map((v) => Math.round(v / u) * u);
      if (on < 0) continue;
      s.globalAlpha = on * n * 0.3; s.fillStyle = "#d9ff8a"; s.fillRect(a - 2 * u, b - 2 * u, 5 * u, 5 * u); s.globalAlpha = on * n; s.fillStyle = "#f6ffc9"; s.fillRect(a, b, u, u);
    }
    this.glitter(s, false);
    const fly = this.party?.flyer;
    if (fly > 0 && fly < 1.25) {  // one cube flies right at the viewer
      const h = this.map.stations[8], [a, b] = to(h.x + 24, h.y + 24, 30), k = fly / 1.25, art = this.atlas.get("cube:yellow:12"), size = 0.4 + k * k * k * 13, x = a + (this.w * 0.46 - a) * k, y = b - Math.sin(k * 2.6) * this.h * 0.55 + k ** 4 * this.h * 1.5;
      s.drawImage(art.c, Math.round(x - art.c.width * size / 2), Math.round(y - art.c.height * size / 2), Math.round(art.c.width * size), Math.round(art.c.height * size));
    }
  }

  glitter(s, far) {  // sparks: those of the fireworks are behind the island, the others are hidden by what stands in front of them
    const u = this.u;
    for (const p of this.sparks) {
      if (!!p.far !== far || (!far && (this.hidden(p.x, p.y, p.z) || this.nodes.some((n) => covers(n.hull, p.x, p.y, p.z))))) continue;
      const [a, b] = this.spot(p.x, p.y, p.z);
      s.globalAlpha = Math.min(1, (1 - p.age / p.long) * 2.2); s.fillStyle = p.c; s.fillRect(a, b, p.s * u, p.s * u);
    }
    s.globalAlpha = 1;
  }

  get loaded() { return !!(this.state.pack || this.active() >= 0 || this.state.waiting === 0) && this.state.end !== "folder"; }  // the parcel lies in the cart
  sound(name, place, more) {  // place – a point of the world: from the left or from the right; what is out of the picture or of the window is not heard. A scene that is held is being filmed or checked
    if (this.held || !this.visible || !window.FuzzSound) return;
    const x = place ? this.spot(...place)[0] / this.w : 0.5;
    if (x > -0.05 && x < 1.05) window.FuzzSound.play(name, { pan: x * 1.6 - 0.8, scene: true, ...more });
  }

  // ── Clicks and the pointer ──
  locate(e) { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * this.w, (e.clientY - r.top) / r.height * this.h]; }
  pick([px, py]) {  // a ray goes from the viewer until it meets the ground or a building
    const u = this.u, a = (px + this.dx) / u, b = 2 * (py + this.dy) / u, x0 = (a + b) / 2, y0 = (b - a) / 2, f = this.map.field;
    for (let k = 100; k > -20; k -= 2) { const h = f.at(x0 + k, y0 + k); if (h > -20 && h >= k && h - k < 90) return [x0 + k, y0 + k, k]; }
    return null;
  }
  mark() {  // a frame on the block that will break
    const p = this.pick(this.point), what = p && this.dig.look(p);
    this.canvas.style.cursor = what && !what.firm && what.kind !== "thing" ? "pointer" : "";
    if (what?.kind === "cell" && !what.firm) this.over = what;
  }
  knock(point) {
    if (!this.map) return;
    if (calm.matches) {  // nothing moves and nothing breaks, the blow is only heard
      const p = this.pick(point), what = p && this.dig.look(p);
      if (what) this.sound("hit", p, { of: this.dig.matter(what), hand: true });
      return;
    }
    this.stir(2);
    const mate = this.crew && this.mates.tap(point);
    if (mate) { this.sound("hello", null, { of: mate.kind, pan: point[0] / this.w * 1.6 - 0.8, touch: true }); return; }
    const p = this.pick(point);
    if (!p) return;
    const near = (this.bugs ?? []).findIndex(([x, y]) => Math.hypot(p[0] - x - 9, p[1] - y - 9) < 17), [a, b] = this.cartAt();
    if (near >= 0) { this.poked = near; this.poke = 1; this.sound("chirp", p, { touch: true }); return; }
    if (this.island && Math.hypot(p[0] - a - 8, p[1] - b - 8) < 15) { this.bump = 0; this.sound("hit", p, { of: "metal", touch: true, loud: 0.6 }); return; }
    this.dig.strike(p);
  }
}
