// The sky: bands of the sunset, square sun and moon, stars, cloud bricks, far islands, birds. From far to near: stars, the sun or the moon, clouds, islands, birds, and then the world.
// Everything moves by whole points of the screen: grid is the number of screen points in a point of the drawing.
"use strict";
import { bake, box, css, dice, flat, mix, rgb, sheet } from "./world-blocks.js";

// Three times: day, sunset, night. Five colours each, from top to bottom
const SKY = [["#4aa3e6", "#6cb8ee", "#93cff5", "#bfe4fb", "#e6f6ff"], ["#3b4a94", "#8a63a8", "#e07f7a", "#ffae6b", "#ffdc94"], ["#0a1230", "#111d47", "#1a2a5e", "#263a75", "#354c8c"]].map((l) => l.map(rgb));
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const at = (stops, k) => { const p = Math.min(0.9999, Math.max(0, k)) * (stops.length - 1), i = Math.floor(p); return mix(stops[i], stops[i + 1], p - i); };
const three = (n, list) => (n < 0.5 ? mix(list[0], list[1], n * 2) : mix(list[1], list[2], n * 2 - 1));

function cloud(seed, u, night, thin) {
  const r = dice(seed), list = [], w = 30 + Math.floor(r() * 34), d = 14 + Math.floor(r() * 12), c = night ? "cloudnight" : "cloudday";
  list.push(box(0, 0, 0, w, d, thin ? 5 : 8, c));
  list.push(box(6 + Math.floor(r() * 8), 3, thin ? 5 : 8, Math.floor(w * 0.5), d - 6, thin ? 4 : 7, c));
  list.push(box(-10, 4, 1, 10, d - 7, 5, c), box(w, 3, 0, 9 + Math.floor(r() * 9), d - 8, 5, c));
  if (r() < 0.6) list.push(box(8, d, 0, w - 18, 6, 5, c));
  return bake(list, u);
}
function islet(seed, u) {
  const r = dice(seed), list = [], n = 2 + Math.floor(r() * 2);
  for (let x = -n; x <= n; x++) for (let y = -n; y <= n; y++) {
    const d = Math.hypot(x, y);
    if (d > n + 0.2) continue;
    list.push(box(x * 8, y * 8, -8, 8, 8, 8, "grass"));
    for (let z = 1; z <= Math.round((n - d) * 1.6 + r()); z++) list.push(box(x * 8, y * 8, -8 - z * 8, 8, 8, 8, z < 2 ? "dirt" : "stone"));
  }
  for (const [x, y, c] of [[-1, 0, "leaf"], [1, -1, "gold"], [0, 1, "pine"]]) if (r() < 0.85) list.push(box(x * 8 + 3, y * 8 + 3, 0, 2, 2, 7, "log"), box(x * 8 - 2, y * 8 - 2, 7, 12, 12, 7, c), box(x * 8 + 1, y * 8 + 1, 14, 6, 6, 4, c));
  return bake(list, u);
}

function haze(art, color, a) {
  const c = sheet(art.c.width, art.c.height), g = c.getContext("2d");
  g.drawImage(art.c, 0, 0); g.globalCompositeOperation = "source-atop"; g.globalAlpha = a; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return c;
}

export class Sky {
  constructor(u, kind) {
    const r = dice(kind === "login" ? 8 : 3);
    this.u = u; this.grid = 1;
    this.kind = kind;
    this.seen = null;
    this.size = Math.round(u * 1.5);  // the points of the sun and the moon are larger
    this.sun = flat("sun", this.size);
    this.moon = flat("moon", this.size);
    this.stars = Array.from({ length: 90 }, () => ({ x: r(), y: r() * r(), big: r() < 0.16, p: r() * 6.3, v: 0.4 + r() * 1.3 }));
    // depth – part of the camera shift: far ones move slower
    this.clouds = Array.from({ length: 9 }, (_, i) => ({ day: cloud(100 + i, u, false, i % 3 === 0), night: cloud(100 + i, u, true, i % 3 === 0), x: i / 9 + r() * 0.06, y: i < 6 ? 0.03 + r() * 0.5 : 0.8 + r() * 0.16, v: 2 + r() * 3, depth: i < 6 ? 0.18 + r() * 0.15 : 0.45, near: i >= 6 }));
    this.islets = (kind === "launch" || kind === "home" ? [] : [[0.1, 0.34, 301], [0.7, 0.14, 302], [0.92, 0.52, 303]]).map(([x, y, s]) => ({ x, y, art: islet(s, u), p: r() * 6 }));
    this.birds = null;
    this.nextBird = 6 + r() * 8;
  }

  // floor – the colour at the bottom of the sky; gap – the middle of the free place for the sun and the moon
  paint(g, w, h, n, t, cam, floor = null, gap = null) {
    const u = this.u, id = `${w}.${h}.${Math.round(n * 48)}.${floor ?? ""}`;
    if (id !== this.seen) {  // Bayer pattern: colours change through dots, not a smooth fill
      this.seen = id;
      const rows = Math.ceil(h / u / 2) + 1, c = sheet(4, rows), q = c.getContext("2d"), image = q.createImageData(4, rows), stops = SKY[0].map((_, i) => (i === 4 && floor ? floor : three(n, SKY.map((s) => s[i]))));
      for (let y = 0; y < rows; y++) for (let x = 0; x < 4; x++) {
        const level = (y / rows) * 14, cell = Math.floor(level) + (level % 1 > (BAYER[(y & 3) * 4 + x] + 0.5) / 16 ? 1 : 0), v = at(stops, cell / 14), i = (y * 4 + x) * 4;
        image.data.set([v[0], v[1], v[2], 255], i);
      }
      q.putImageData(image, 0, 0);
      if (this.base?.width !== w || this.base.height !== h) this.base = sheet(w, h);
      const b = this.base.getContext("2d");
      b.setTransform(u * 2, 0, 0, u * 2, 0, 0); b.imageSmoothingEnabled = false; b.fillStyle = b.createPattern(c, "repeat"); b.fillRect(0, 0, w / u / 2 + 1, h / u / 2 + 1);
    }
    g.drawImage(this.base, 0, 0);  // painted once, only copied in every frame
    const dark = Math.max(0, n * 2 - 1);
    if (dark > 0.02) for (const s of this.stars) {
      const a = dark * (0.45 + 0.55 * Math.abs(Math.sin(t * s.v + s.p))), x = this.snap(((s.x * w - cam.x * 0.03) % w + w) % w), y = this.snap(s.y * h * 0.8);
      g.fillStyle = `rgba(235,242,255,${a.toFixed(2)})`;
      g.fillRect(x, y, u, u);
      if (s.big) { g.fillRect(x - u, y, u * 3, u); g.fillRect(x, y - u, u, u * 3); }
    }
    // At the sign-in page a board stands on the left, so the sun and the moon are more to the right
    const x = gap === null ? w * (this.kind === "login" && w > h ? 0.36 : 0.18) : gap - 8 * this.size, high = gap === null ? h * 0.09 : this.top * u;
    this.disc(g, this.sun, x, high + h * n * 1.5, "#fff0b0", 1 - n);
    this.disc(g, this.moon, x, high + h * 1.1 * (1 - Math.min(1, n * 1.12)), "#b9c9f5", dark);
    this.drift(g, w, h, n, t, cam, false);
    for (const i of this.islets) {
      const x = this.snap(i.x * w - cam.x * 0.08), y = this.snap(i.y * h + Math.sin(t * 0.35 + i.p) * 3);
      const far = (i.far ??= [["#bfe0f7", 0.4], ["#1a2a5e", 0.62]].map(([c, a]) => haze(i.art, c, a)));  // far away: solid, in a haze and in front of the clouds
      g.drawImage(far[dark > 0.4 ? 1 : 0], x - i.art.x, y - i.art.y);
    }
  }

  snap(v) { return Math.round(v * this.grid) / this.grid; }
  disc(g, art, x, y, glow, k) {
    if (k <= 0) return;
    const u = this.u, s = 16 * this.size;
    x = this.snap(x); y = this.snap(y);
    const c = rgb(glow);
    for (const [p, a] of [[13, 0.1], [8, 0.14], [4, 0.22]]) { g.fillStyle = css(c, a * k); g.fillRect(x - p * u, y - p * u, s + 2 * p * u, s + 2 * p * u); }
    g.drawImage(art, x, y);
  }

  drift(g, w, h, n, t, cam, near) {
    const u = this.u, span = w + 260 * u;
    for (const c of this.clouds) {
      if (c.near !== near) continue;
      const x = this.snap(((c.x * span + t * c.v * u - cam.x * c.depth) % span + span) % span - 130 * u), y = this.snap(near ? h / 2 - cam.y + (74 + (c.y - 0.8) * 330) * u : c.y * h), k = near ? 0.94 : 0.86;
      if (n < 1) { g.globalAlpha = k * (n < 0.5 ? 1 : 2 - n * 2); g.drawImage(c.day.c, x, y); }
      if (n > 0.3) { g.globalAlpha = k * 0.8 * Math.min(1, (n - 0.3) / 0.5); g.drawImage(c.night.c, x, y); }
    }
    g.globalAlpha = 1;
  }

  flock(g, atlas, w, h, t, n) {  // two or three birds fly by now and then
    if (n > 0.6) return;
    if (!this.birds && t > this.nextBird) this.birds = { from: t, y: 0.08 + Math.random() * 0.2, count: 2 + Math.floor(Math.random() * 2) };
    if (!this.birds) return;
    const u = this.u, k = (t - this.birds.from) * 34 * u;
    for (let i = 0; i < this.birds.count; i++) {
      const art = atlas.get(`bird:${Math.floor(t * 6 + i) % 2}`), x = this.snap(k - 30 * u - i * 17 * u), y = this.snap(this.birds.y * h + k * 0.12 + (i % 2) * 11 * u + Math.sin(t * 3 + i) * 2 * u);
      g.drawImage(art.c, x, y);
    }
    if (k > w + 90 * u) { this.birds = null; this.nextBird = t + 14 + Math.random() * 22; }
  }
}
