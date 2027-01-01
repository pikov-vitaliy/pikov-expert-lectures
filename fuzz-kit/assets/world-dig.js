// Breaking blocks: cracks, a pit, a small cube to keep, and in a few seconds the block grows again.
// The ground is not built anew: a patch for one block goes over the ready picture.
"use strict";
import { SIDE, cube, sheet, swatch, tint } from "./world-blocks.js";
import { hull } from "./world-order.js";
import { repaint } from "./world-places.js";

const NEED = { stone: 4, deep: 4, cobble: 4, violetblock: 4 };  // other blocks break after three blows
const HEAL = 3, GROW = 6.5, RISE = 0.45, MOST = 24;  // seconds until the cracks heal, until the new block, its growth; pits at the same time
const GEM = { orered: "red", oregold: "yellow", oreblue: "blue", oregreen: "green" };
// The ore at the tower belongs to a station, so it is described separately: place and visible faces
const ORES = [[16, 0, 2, "oregreen", 2], [32, 0, 2, "oreblue", 6], [16, 0, 18, "oregold", 2], [32, 0, 18, "orered", 7]];
const name = (x, y, z) => `${x},${y},${z}`;
const bounce = (k) => (k >= 1 ? 1 : 1 - Math.cos(k * 7.5) * (1 - k) ** 2);  // grew, went over the size, settled

export class Digger {
  constructor(scene) { this.s = scene; this.holes = new Map(); this.trees = new Map(); this.ores = new Map(); this.loot = []; this.art = new Map(); }

  // ── What is under the pointer ──
  look([x, y, z]) {
    const m = this.s.map;
    if (m.surprise && Math.abs(x) < 9 && Math.abs(y) < 9 && z > 1) return { kind: "surprise" };
    const tree = m.trees.find((i) => Math.abs(x - i.x - 8) < 12 && Math.abs(y - i.y - 8) < 12 && z > i.z + 2 && z < i.z + 40);  // before the station: trees stand close to it
    if (tree) return { kind: "tree", tree };
    for (const h of m.houses) if (x > h.x - 5 && y > h.y - 7 && x < h.x + 48.5 && y < h.y + 48.5) return { kind: "house", house: h, at: [x - h.x, y - h.y, z] };
    const thing = m.models.find((b) => x > b.x - 1 && y > b.y - 1 && z > b.z - 1 && x < b.x + b.dx + 1 && y < b.y + b.dy + 1 && z < b.z + b.dz + 1 && b.z + b.dz > 1);
    if (thing) return { kind: "thing", t: thing.t };
    const cx = Math.floor((x - 0.6) / 16), cy = Math.floor((y - 0.6) / 16);
    if (m.pool.has(`${cx},${cy}`)) return { kind: "water" };
    for (let cz = Math.floor((z - 0.6) / 16); cz >= -5; cz--) {
      const t = m.cells.get(name(cx, cy, cz));
      if (t) return { kind: "cell", x: cx, y: cy, z: cz, t, id: name(cx, cy, cz), firm: t.startsWith("rail") || this.held(m).has(`${cx},${cy}`) };
    }
    return null;
  }
  held(m) {  // cells with something on them cannot be dug
    if (m.fixed) return m.fixed;
    m.fixed = new Set(m.trees.map((i) => `${i.x / 16},${i.y / 16}`));
    for (const b of m.models) for (let x = Math.floor(b.x / 16); x * 16 < b.x + b.dx; x++) for (let y = Math.floor(b.y / 16); y * 16 < b.y + b.dy; y++) m.fixed.add(`${x},${y}`);
    return m.fixed;
  }

  // ── A blow ──
  strike(point) {
    const s = this.s, what = this.look(point);
    if (!what) return;
    const chips = (t, count, big = 0, up = 0) => { s.sound("hit", point, { of: t, up, hand: true, loud: big ? 1 : 0.75 }); s.crumb([point[0] + 1, point[1] + 1, Math.max(1, point[2] + 2)], swatch(t), big ? 24 : 16, big ? 44 : 32, [5, 5], count, big); };
    if (what.kind === "water") { s.sound("hit", point, { of: "water", hand: true }); s.splash(point[0], point[1]); return; }
    if (what.kind === "thing" || (what.kind === "cell" && what.firm)) { chips(what.t, 7); return; }
    if (what.kind === "house") { this.house(what, chips, point); return; }
    if (what.kind === "tree") {
      const i = what.tree, d = this.of(this.trees, i, { need: 4 }), leaf = i.crown;
      if (d.broken) { chips("log", 6); return; }
      chips(leaf, 8, 1, d.stage);
      if (this.hit(d)) { s.sound("burst", point, { of: leaf, late: true }); s.crumb([i.x + 8, i.y + 8, i.z + 22], swatch(leaf), 34, 46, null, 34, 2); this.drop(`mini:${leaf}`, i.x + 8, i.y + 8, i.z + 20); }
      return;
    }
    const lone = what.kind === "surprise", t = lone ? "violetblock" : what.t, d = this.of(this.holes, lone ? "surprise" : what.id, lone ? { t, need: 4, lone } : { ...what, need: NEED[t] ?? (GEM[t] ? 4 : 3) });
    if (d.broken) { if (d.lone || !this.hollow(what.id, d, point)) chips("dirt", 4); return; }
    chips(t, 9, 1, d.stage);
    if (!this.hit(d)) return;
    s.sound("burst", point, { of: t, late: true });
    if (GEM[t]) s.sound("gems", point, { late: true, wait: 0.08 });
    const [x, y, z] = lone ? [0, 0, 8] : [what.x * 16 + 8, what.y * 16 + 8, what.z * 16 + 14];
    s.crumb([x, y, z], swatch(t), 30, 52, null, 26, 2);
    if (GEM[t]) for (const k of [0, 1, 2]) this.drop(`gem:${GEM[t]}`, x, y, z, k); else this.drop(`mini:${t}`, x, y, z);
    this.art.clear();
    const open = [...this.holes.values()].filter((h) => h.broken && h.broken < GROW);
    if (open.length > MOST) open.sort((a, b) => b.broken - a.broken)[0].broken = GROW;  // the oldest pit closes earlier
  }
  hollow(id, d, [x, y, z]) {  // is there only the sky at this point of the pit
    const sky = this.pit(id, d).sky, u = this.s.map.u;
    return !!sky && sky.c.getContext("2d").getImageData(Math.floor((x - y) * u + sky.x), Math.floor(((x + y) / 2 - z) * u + sky.y), 1, 1).data[3] > 0;
  }
  part({ house: h, at: [x, y, z] }) { return h.id === "folder" && z > 8 ? "chest" : h.list.findLast((b) => x + h.x > b.x - 1.5 && y + h.y > b.y - 1.5 && z > b.z - 1.5 && x + h.x < b.x + b.dx + 1.5 && y + h.y < b.y + b.dy + 1.5 && z < b.z + b.dz + 1.5)?.t ?? "planks"; }
  vein({ house: h, at: [x, y, z] }) { return h.id === "targets" && ORES.find((o) => x > o[0] - 1 && x < o[0] + 17 && y > -1 && y < 17.5 && z > o[2] - 1 && z < o[2] + 17); }
  matter(what) { return what.kind === "tree" ? what.tree.crown : what.kind === "house" ? (this.vein(what) || [])[3] ?? this.part(what) : { water: "water", surprise: "violetblock" }[what.kind] ?? what.t; }
  house(what, chips, point) {
    const s = this.s, h = what.house, ore = this.vein(what);
    if (!ore) { chips(this.part(what), 9, 1); s.jolt(h.id); return; }
    const d = this.of(this.ores, ore[3], { need: 3 });
    if (d.broken) { chips("stone", 7); return; }
    chips(ore[3], 9, 1, d.stage);
    if (!this.hit(d)) return;
    s.sound("burst", point, { of: ore[3], late: true });
    s.sound("gems", point, { late: true, wait: 0.08 });
    for (const k of [0, 1, 2]) this.drop(`gem:${GEM[ore[3]]}`, h.x + ore[0] + 12, h.y + 20, ore[2] + 10, k);
  }
  of(map, id, fresh) { if (!map.has(id)) map.set(id, { stage: 0, rest: 0, broken: 0, ...fresh }); return map.get(id); }
  hit(d) { d.stage++; d.rest = 0; d.shake = 0.25; if (d.stage < d.need) return false; d.broken = 0.001; return true; }
  drop(art, x, y, z, k = 0) { if (this.loot.length < 30) this.loot.push({ art, x, y, z, vx: 10 + (k - 1) * 14 * (k ? 1 : 0), vy: 10 - (k - 1) * 14 * (k ? 1 : 0), vz: 62 + k * 6, age: -k * 0.08, spin: k * 1.3 }); }

  step(dt) {
    for (const map of [this.holes, this.trees, this.ores]) for (const [id, d] of map) {
      d.rest += dt; d.shake = Math.max(0, (d.shake ?? 0) - dt);
      if (d.broken) { if (d.broken <= GROW && d.broken + dt > GROW && d.need && id !== "surprise") this.s.sound("grow", id.crown ? [id.x, id.y, id.z + 20] : d.x === undefined ? null : [d.x * 16 + 8, d.y * 16 + 8, d.z * 16 + 16], { loud: 0.4 }); d.broken += dt; if (d.broken > GROW + RISE) { map.delete(id); this.art.clear(); } }
      else if (d.rest > HEAL) map.delete(id);
    }
    this.flowers();
    const s = this.s, [a, b] = s.cartAt();
    for (const l of this.loot) {
      l.age += dt;
      if (l.age < 1) {
        l.vz -= 190 * dt; l.x += l.vx * dt; l.y += l.vy * dt; l.z += l.vz * dt;
        if (l.z < 1 && l.vz < 0) { if (l.vz < -45 && !l.fell) { l.fell = true; s.sound("tap", [l.x, l.y, 0], { loud: 0.5, up: l.art.startsWith("gem") ? 8 : 0 }); } l.z = 1; l.vz *= -0.55; l.vx *= 0.6; l.vy *= 0.6; }
        l.from = [l.x, l.y, l.z];
      } else {  // then the cube flies into the cart, and where there is no cart it fades away
        const k = Math.min(1, (l.age - 1) / 0.75), q = k * k, to = s.island ? [a + 8, b + 8, 16] : [l.from[0], l.from[1], l.from[2] + 60];
        [l.x, l.y, l.z] = l.from.map((v, i) => v + (to[i] - v) * q); l.z += Math.sin(k * Math.PI) * (s.island ? 34 : 0); l.pale = s.island ? 1 : 1 - k;
        if (k === 1) { l.gone = true; if (s.island) { s.sound("collect", [a + 8, b + 8, 16], { loud: 0.7 }); s.bump = Math.min(s.bump, 0.3); for (let i = 0; i < 7; i++) s.spark([a + 8, b + 8, 18], ["#ffd36b", "#fff6dc"], 26); } }
      }
    }
    if (this.loot.some((l) => l.gone)) s.stir();
    this.loot = this.loot.filter((l) => !l.gone);
  }
  moves() { return this.loot.length > 0 || [this.holes, this.trees, this.ores].some((map) => [...map.values()].some((d) => d.shake > 0 || d.broken > GROW)); }  // an open pit just waits

  // ── Drawing ──
  pit(id, d) { return this.keep(`pit.${id}`, () => this.trace(d, null)); }
  deep() { for (const [id, d] of this.holes) if (d.broken && !d.lone && this.pit(id, d).sky) return true; return false; }  // there is a pit with nothing but the sky behind it
  ground() {  // pits, cracks and growing blocks. A patch is as large as its block, so whatever stands in front of the block hides the patch too
    const s = this.s, put = (c, art, more) => s.put({ art, x: 0, y: 0, z: 0, alpha: 1, hull: hull(c.x * 16, c.y * 16, c.z * 16, 16, 16, 16), ...more });
    for (const [id, d] of this.holes) {
      if (d.lone) continue;
      if (d.broken) {
        const pit = this.pit(id, d), grow = (d.broken - GROW) / RISE;
        if (pit.sky) put(d, pit.sky, { mode: "destination-out" });
        put(d, pit);
        if (grow > 0) { const k = bounce(grow); put(d, this.keep(`own.${id}`, () => this.trace(d, d.t)), { tall: k, wide: k }); }
      } else put(d, this.keep(`crack${this.level(d)}.${id}`, () => this.trace(d, `crack${this.level(d)}`)));
    }
    const c = s.over;
    if (c && !this.holes.get(c.id)?.broken) put(c, this.keep(`edge.${c.id}`, () => this.trace(c, "edge")), { alpha: 0.82 + 0.18 * Math.sin(s.t * 6) });
  }
  flowers() {  // a flower goes away with the first blow and comes back with the block
    const m = this.s.map, bare = m?.sprigs?.filter((p) => this.holes.has(p.id)).map((p) => p.id) ?? [], changed = m?.pieces?.filter((p) => p.sprig && bare.includes(p.sprig) !== m.off.has(p.sprig)) ?? [];
    if (!changed.length) return;
    m.off = new Set(bare);
    repaint(m, changed);
  }
  level(d) { return Math.max(1, Math.min(4, Math.ceil(d.stage / d.need * 4))); }
  ore() {  // the ore at the tower, called by the station itself
    for (const [x, y, z, t, only] of ORES) {
      const d = this.ores.get(t);
      if (d) this.s.s(d.broken ? `skin:deep:${only}` : `skin:crack${this.level(d)}:${only}`, x, y, z);
    }
    if (this.ores.get("oreblue")) this.s.s("slab:cobble:9:9:7", 36, 18, 2);
  }
  treeOf(i) { return this.trees.get(i); }
  growth(d) { return d?.broken ? Math.max(0, bounce((d.broken - GROW) / RISE)) * (d.broken > GROW ? 1 : 0) : 1; }
  drops() { for (const l of this.loot) if (l.age > 0) this.s.spin(l.art, l.x, l.y, l.z, l.age * 7 + l.spin, l.pale ?? 1); }

  keep(id, make) {
    if (!this.art.has(id)) { if (this.art.size > 80) this.art.clear(); this.art.set(id, make()); }
    return this.art.get(id);
  }
  // A patch for one block. For each point of the screen a ray goes into the world cell by cell. The point is ours when this block is the first on its way.
  // paint – what to draw on the faces; null – take the block away and show what is behind it
  trace(c, paint) {
    const m = this.s.map, u = m.u, w = 32 * u, x0 = (c.x - c.y - 1) * 16 * u, y0 = ((c.x + c.y) * 8 - (c.z + 1) * 16) * u, art = sheet(w, w), g = art.getContext("2d"), image = g.createImageData(w, w), data = new Uint32Array(image.data.buffer);
    const solid = (x, y, z) => m.cells.get(name(x, y, z)) ?? (z === -1 && m.pool.has(`${x},${y}`) ? "water0" : null), dug = (x, y, z) => { const h = this.holes.get(name(x, y, z)); return h?.broken && !h.lone; };
    const skin = paint && cube(paint);
    let sky = null;
    for (let py = 0; py < w; py++) for (let px = 0; px < w; px++) {
      const a = (x0 + px + 0.5) / u, b = (y0 + py + 0.5) / u, start = (c.z + 3) * 16 - 0.01;
      let X = a / 2 + b + start, Y = b - a / 2 + start, Z = start, x = Math.floor(X / 16), y = Math.floor(Y / 16), z = Math.floor(Z / 16), side = 0, mine = false, seen = 0;
      for (let n = 0; n < 40 && z > -8; n++) {
        const t = solid(x, y, z);
        if (t && !mine) { if (x !== c.x || y !== c.y || z !== c.z) break; mine = true; if (paint) { seen = this.texel(skin, side, X, Y, Z, SIDE[side]); break; } }
        if (t && !dug(x, y, z)) { const deep = Math.max(0.5, 0.86 - (c.z * 16 + 16 - Z) * 0.014); seen = this.texel(cube(t), side, X, Y, Z, SIDE[side].map((v) => v * deep)); break; }
        const fx = X - x * 16, fy = Y - y * 16, fz = Z - z * 16, d = Math.min(fx, fy, fz);
        X -= d; Y -= d; Z -= d;
        if (d === fz) { z--; side = 0; Z = (z + 1) * 16; } else if (d === fy) { y--; side = 1; Y = (y + 1) * 16; } else { x--; side = 2; X = (x + 1) * 16; }
      }
      if (seen) data[py * w + px] = seen; else if (mine && !paint) (sky ??= new Uint8Array(w * w))[py * w + px] = 1;
    }
    g.putImageData(image, 0, 0);
    const out = { c: art, x: -x0, y: -y0 };
    if (sky) {  // nothing behind the block: the sky is there
      const hole = sheet(w, w), q = hole.getContext("2d"), cut = q.createImageData(w, w);
      sky.forEach((v, i) => { if (v) cut.data[i * 4 + 3] = 255; });
      q.putImageData(cut, 0, 0);
      out.sky = { c: hole, x: -x0, y: -y0 };
    }
    return out;
  }
  texel(skin, side, X, Y, Z, light) {
    const down = 15 - (Math.floor(Z - 0.001) & 15), i = side === 0 ? (Math.floor(Y) & 15) * 16 + (Math.floor(X) & 15) : side === 1 ? down * 16 + (Math.floor(X) & 15) : down * 16 + 15 - (Math.floor(Y) & 15), c = skin[side][i];
    return c ? tint(c, light) : 0;
  }
}
