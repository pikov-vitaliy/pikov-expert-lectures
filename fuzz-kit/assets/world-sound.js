// What of the scene is heard. It looks at the state after every step and calls FuzzSound at the moment of the contact: a hammer that has come down, a cube on its place, a cart at a joint of the rails.
// The phases are those of world-stations.js: a changed time there has to be changed here too.
"use strict";
import { ORDER } from "./world-stations.js";

const FRESH = 25, FAR = 0.3;  // seconds: work is loud when a station has just begun and while the person is over the scene, then it goes on quietly for hours

export class Ears {
  constructor(scene) {
    this.s = scene; this.seen = new Map();
    this.forget();
    const live = document.getElementById("live");
    live?.addEventListener("refresh-over", () => { this.lost = true; });  // what the launch does now is not known: the work is not heard
    live?.addEventListener("refresh-back", () => { this.lost = false; this.seen.clear(); });  // what was missed is not caught up with
  }
  forget() { this.seen.clear(); this.rode = false; this.hatch = this.s.hatch; this.bump = this.s.bump; this.party = null; }

  // The state from the server. Not at the first opening and not for another launch: that has happened before the person came
  apply(old, next, fresh) {
    this.lost = false;
    if (fresh) { this.s.bump = 9; this.forget(); window.FuzzSound?.hush(); return; }
    const s = this.s, same = next.pack === old.pack, went = (to) => ORDER.find((id) => old.stations[id] !== to && next.stations[id] === to);  // a quick station may begin and end between two refreshes
    const at = (id) => { const h = s.map?.stations?.find((one) => one.id === id); return h ? [h.x + 24, h.y + 24, 20] : null; };
    const bad = same && went("failed"), good = same && went("done");
    if (bad || (next.end === "failed" && !old.end)) s.sound("failed", bad ? at(bad) : null);
    else if (next.kits > old.kits) s.sound("assembled", at("kit"));
    else if (good) s.sound("done", at(good));
    if (same && !next.end && next.harnesses > old.harnesses && !window.FuzzMusic?.state().on) s.sound("ready", at("review"), { wait: 0.35 });  // the music has its own signal for a ready harness
    if (!same) this.rode = false;
  }

  contact(name, age, period, at = 0) {  // the number of the beat when its contact has just been passed, otherwise -1
    const beat = Math.floor((age - at) / period), was = this.seen.get(name);
    this.seen.set(name, beat);
    return was !== undefined && beat === was + 1 && beat >= 0 ? beat : -1;  // a jump of the clock is not a contact
  }

  step(dt) {
    const s = this.s;
    if (!s.map) return;
    if (s.island) { this.ride(); this.bug(); this.feast(dt); }
    if (!s.island || this.lost) return;
    for (const h of s.map.houses) {
      const one = s.st[h.id];
      if (one.state === "now" && one.on > 0.4) this.work(h.id, one.age, dt, (name, x, y, z, more = {}) => s.sound(name, [h.x + x, h.y + y, z], { ...more, loud: (more.loud ?? 1) * 0.36 * one.on * (s.point || one.age < FRESH ? 1 : FAR) }));
      else for (const name of this.seen.keys()) if (name.startsWith(h.id)) this.seen.delete(name);
    }
  }

  ride() {
    const s = this.s, [a, b] = s.cartAt(), place = [a + 8, b + 8, 8], rides = !!s.speed, joint = Math.floor(s.cart * 2);
    if (rides && !this.rode) s.sound("start", place, { loud: 0.7 });
    if (rides && this.rode && joint !== this.joint) s.sound("rail", place, { loud: 0.3 + Math.min(0.4, Math.abs(s.speed.v) * 0.05), up: Math.min(5, Math.abs(s.speed.v) * 0.4) });
    if (!rides && this.rode && Math.abs(s.cart - s.goal()) < 0.01) s.sound("arrive", place, { loud: 0.8 });
    for (const land of [0.45, 0.9]) if (s.loaded && this.bump < land && s.bump >= land && s.bump < land + 0.2) s.sound("hit", place, { of: "wood", loud: land < 0.5 ? 0.6 : 0.35 });  // the parcel jumps in the cart
    this.rode = rides; this.joint = joint; this.bump = s.bump;
  }

  bug() {  // a finding: the block cracks, bursts, and the bug jumps out
    const s = this.s, now = s.hatch, was = now < this.hatch ? 0 : this.hatch, h = s.map.stations[5], at = [h.x + 32, h.y + 20, 12], lawn = [h.x + 40, h.y + 60, 0];
    this.hatch = now;
    for (const [when, name, place, more] of [[0.05, "hit", at, { of: "stone" }], [0.5, "hit", at, { of: "stone", up: 2 }], [1, "burst", at, { of: "violetblock" }], [1.1, "gasp", at, { loud: 0.7 }], [2.7, "boing", at, {}], [3.45, "tap", lawn, { loud: 0.8 }], [3.6, "chirp", lawn, { loud: 0.7 }]])
      if (was < when && now >= when && now < when + 0.3) s.sound(name, place, more);
  }

  feast(dt) {  // the folder is ready: the chest trembles and opens. Rockets are heard from the scene itself
    const s = this.s, p = s.party;
    if (!p || p.done || s.speed) { this.party = p?.age ?? null; return; }
    const was = this.party ?? p.age, h = s.map.stations[8], at = [h.x + 24, h.y + 24, 20], since = p.age - 1.1;
    this.party = p.age;
    if (p.age > 0 && since < 0 && this.contact("chest", p.age, 0.125) >= 0) s.sound("rattle", at, { loud: 0.3 + 0.5 * p.age, up: p.age * 3 });
    if (was < 1.1 && since >= 0) s.sound("open", at, { loud: 1.2 });
    if (since > 0.4 && since < 6 && Math.random() < dt * 9 * Math.min(1, 6 - since)) s.sound("tap", at, { loud: 0.35, up: Math.random() * 6 });
    if (was < 2.6 && p.age >= 2.6) s.sound("whoosh", null, { loud: 0.6 });
  }

  work(id, age, dt, emit) {
    const contact = (name, period, at) => this.contact(`${id}.${name}`, age, period, at);
    if (id === "unpack") {
      if (contact("box", 5, 0.7) >= 0) emit("pop", 23, 23, 14);
      for (let i = 0; i < 5; i++) if (contact(`cube${i}`, 5, 1.6 + 0.55 * i) >= 0) emit("tap", 24, 30, 4, { up: i });
    } else if (id === "build") {
      if (Math.random() < dt * 7) emit("fire", 16, 32, 10, { loud: 0.7 });
      for (let i = 0; i < 3; i++) for (const gate of [9, 22, 33]) if (contact(`iron${i}.${gate}`, 44 / 9, (gate - i * 14.7) / 9) >= 0) emit("press", 38, 20, 8, { loud: 0.7, up: gate / 11 });
    } else if (id === "targets") {
      if (contact("aim", 1.1, 0.45) >= 0) emit("lock", 24, 24, 20);
    } else if (id === "harness") {
      const beat = contact("hammer", 0.55, 0.4125);
      if (beat >= 0 && beat % 17 < 12) emit("hammer", 32, 24, 20, { up: (beat % 17) * 0.35, loud: 1.4 });
      if (contact("frame", 9.35, 6.6) >= 0) emit("full", 26, 22, 24, { loud: 0.8 });
    } else if (id === "samples") {
      if (Math.random() < dt * 9) emit("drop", 24, 24, 4, { loud: 0.6 });
    } else if (id === "trial") {
      if (this.s.hatch < 4.6 || this.s.st.trial.on <= 0.5) return;
      if (contact("shot", 0.24, 0) >= 0) emit("shot", 32, 23, 14, { loud: 0.8 });
      for (let i = 1; i < 5; i++) if (contact(`crack${i}`, 7, 1.3 * i) >= 0) emit("hit", 32, 23, 14, { of: "gravel", up: i, loud: 0.9 });
    } else if (id === "review") {
      for (let i = 0; i < 5; i++) if (contact(`line${i}`, 4.2, 0.6 * i) >= 0) emit("quill", 35, 30, 17, { loud: 0.8 });
      if (contact("stamp", 4.2, 3.2) >= 0) emit("stamp", 39, 33, 17, { loud: 1.4 });
    } else if (id === "kit") {
      const beat = contact("crane", 0.85, 0.6375);
      if (beat >= 0 && beat % 11 < 9) emit("tap", 28, 28, 14, { up: (beat % 11) * 0.7, loud: 1.3 });
      if (contact("full", 9.35, 7.65) >= 0) emit("full", 28, 28, 22);
    } else if (id === "folder" && this.s.open === 0) {
      if (contact("cube", 1.6, 1.1) >= 0) emit("hit", 20, 20, 20, { of: "wood" });
    }
  }
}
