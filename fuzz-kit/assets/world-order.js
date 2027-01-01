// Who is drawn first. The view goes along (1, 1, 1): two boxes can hide each other only when they overlap on the screen,
// and then the edges along the three axes say which one is farther away. Nothing here depends on the centre of an object.
"use strict";

const WIDE = 32;  // screen column for the search of neighbours, in texture points
const DEEP = 3;  // boxes that enter each other by less than this are still ordered by their edges

// A box with its three screen intervals: along x − y, x − z and y − z the view direction disappears
export function hull(x, y, z, dx, dy, dz) {
  const a = x + dx, b = y + dy, c = z + dz;
  return { x0: x, x1: a, y0: y, y1: b, z0: z, z1: c, p0: x - b, p1: a - y, q0: x - c, q1: a - z, r0: y - c, r1: b - z };
}
export function around(list) {  // one box around several bricks
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const b of list) { x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); z0 = Math.min(z0, b.z); x1 = Math.max(x1, b.x + b.dx); y1 = Math.max(y1, b.y + b.dy); z1 = Math.max(z1, b.z + b.dz); }
  return hull(x0, y0, z0, x1 - x0, y1 - y0, z1 - z0);
}
export const shift = (h, x, y, z) => hull(h.x0 + x, h.y0 + y, h.z0 + z, h.x1 - h.x0, h.y1 - h.y0, h.z1 - h.z0);

// −1: a is behind b and goes first, 1: the other way round, 0: they do not meet on the screen or stand inside each other
export function compare(a, b, deep = DEEP) {
  if (a.p0 >= b.p1 || b.p0 >= a.p1 || a.q0 >= b.q1 || b.q0 >= a.q1 || a.r0 >= b.r1 || b.r0 >= a.r1) return 0;
  const back = Math.max(b.x0 - a.x1, b.y0 - a.y1, b.z0 - a.z1), front = Math.max(a.x0 - b.x1, a.y0 - b.y1, a.z0 - b.z1);
  return back === front || Math.max(back, front) < -deep ? 0 : back > front ? -1 : 1;
}
const middle = (h) => h.x0 + h.x1 + h.y0 + h.y1 + h.z0 + h.z1;
export const covers = (h, x, y, z) => x - y > h.p0 && x - y < h.p1 && x - z > h.q0 && x - z < h.q1 && y - z > h.r0 && y - z < h.r1 && Math.max(x - h.x1, y - h.y1, z - h.z1) < -1;  // the point is behind the box or inside it
const meet = (a, b) => a.p0 < b.p1 && b.p0 < a.p1 && a.q0 < b.q1 && b.q0 < a.q1 && a.r0 < b.r1 && b.r0 < a.r1;

const first = (h) => Math.floor(h.p0 / WIDE), last = (h) => Math.floor(h.p1 / WIDE);
function columns(list) {
  const map = new Map();
  list.forEach((n, i) => { for (let c = first(n.hull); c <= last(n.hull); c++) { const k = map.get(c); if (k) k.push(i); else map.set(c, [i]); } });
  return map;
}

// Items { hull } from the farthest to the nearest. Items that stand inside each other keep the order of the list. Loose ones (flying cubes) come last in the list and go by their middle
export function arrange(list) {
  const flying = list.filter((n) => n.loose);
  if (flying.length) list = [...list.filter((n) => !n.loose), ...flying.sort((a, b) => middle(a.hull) - middle(b.hull))];
  const before = list.map(() => []), out = [], seen = new Uint8Array(list.length);
  for (const c of columns(list).values()) for (let i = 1; i < c.length; i++) for (let j = 0; j < i; j++) {
    const a = c[j], b = c[i], free = list[a].loose && list[b].loose, way = compare(list[a].hull, list[b].hull, free ? 0 : DEEP);
    if (way > 0) before[a].push(b); else if (way < 0 || !free && meet(list[a].hull, list[b].hull)) before[b].push(a);
  }
  const visit = (i) => {
    if (seen[i]) return;
    seen[i] = 1;
    for (const j of before[i]) visit(j);
    out.push(list[i]);
  };
  for (let i = 0; i < list.length; i++) visit(i);
  return out;
}

// Things that never move are painted once, in one picture. A moving thing goes on top of it, so whatever stands in front of the moving thing has to be painted again
export class Curtain {
  constructor(list) { this.list = list; this.columns = columns(list); this.over = new Map(); this.marks = new Uint32Array(list.length); this.turn = 0; }
  facing(h, found) {  // everything in front of the box h
    for (let c = first(h); c <= last(h); c++) for (const i of this.columns.get(c) ?? []) if (this.marks[i] !== this.turn && compare(h, this.list[i].hull) < 0) { this.marks[i] = this.turn; found.push(i); }
  }
  above(i) {  // the same for a thing of the picture itself, remembered
    if (!this.over.has(i)) { const own = this.list[i], found = []; for (let c = first(own.hull); c <= last(own.hull); c++) for (const j of this.columns.get(c)) if (j > i && !found.includes(j) && meet(own.hull, this.list[j].hull)) found.push(j); this.over.set(i, found); }
    return this.over.get(i);
  }
  needed(moving) {
    const found = [];
    this.turn++;
    for (const n of moving) this.facing(n.hull, found);
    for (let k = 0; k < found.length; k++) for (const j of this.above(found[k])) if (this.marks[j] !== this.turn) { this.marks[j] = this.turn; found.push(j); }
    return found.sort((a, b) => a - b).map((i) => this.list[i]);
  }
}
