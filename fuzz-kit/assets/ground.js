"use strict";
// The ground at the bottom of the page breaks like in a game: after three blows or a long press a block bursts and leaves a pit, ore gives a nugget, a bug runs away, a chest opens a little.
// In a few seconds everything is as before. It is a decoration: the ground says nothing about the launch, does not move by itself and without the script stays a picture.
{
  const ground = document.querySelector(".ground");
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const SIZE = 16, WIDE = 24, ROWS = 4, SKY = 8;  // ground.png: 24×4 blocks of 16 points, 8 points of grass above them
  // what lies in the blocks of the picture: column.row
  const INSIDE = { 10.3: "chest", 20.2: "bug" };
  for (const [at, what] of [["2.2", 4], ["8.2", 4], ["13.3", 4], ["19.3", 4], ["22.2", 4], ["5.3", 5], ["0.3", 5], ["16.2", 5], ["15.3", 5]]) INSIDE[at] = what;  // number of the piece in bits.png
  const DIRT = new Set([2, 3, 4, 5, 6, 9, 11, 12, 17, 20, 22, 23]);  // columns of the second row that are earth; below it is stone
  const matter = (at) => (at.row === 0 ? "grass" : typeof at.what === "number" ? "ore" : at.row === 1 && DIRT.has(at.col) ? "dirt" : "stone");
  const sound = (name, at, more) => {  // from the side of the block; what has gone out of the window is not heard
    const box = ground.getBoundingClientRect();
    if (box.top < innerHeight && box.bottom > 0) window.FuzzSound?.play(name, { pan: (at.x + at.step / 2) / box.width * 1.6 - 0.8, ...more });
  };
  const cells = new Map();
  let picture = null, down = null, aim = null;

  const make = (name, x, y, s) => {
    const el = document.createElement("i");
    el.className = name;
    el.style.setProperty("--s", s);
    el.style.transform = `translate(${x}px, ${y}px)`;
    ground.append(el);
    return el;
  };
  const play = (el, frames, options, last) => {
    const move = el.animate(frames, { fill: "both", ...options });
    move.finished.then(last ?? (() => el.remove()), () => {});  // cancelled – the element is already removed
    return move;
  };
  const scale = () => parseFloat(getComputedStyle(ground).backgroundSize) / (WIDE * SIZE);
  function find(e) {
    const box = ground.getBoundingClientRect(), s = scale(), step = SIZE * s, start = (box.width - WIDE * step) / 2;
    const col = Math.floor((e.clientX - box.left - start) / step), row = Math.floor((e.clientY - box.top - SKY * s) / step);
    if (row < 0 || row >= ROWS) return null;
    const inner = ((col % WIDE) + WIDE) % WIDE;
    return { key: `${col}.${row}`, x: start + col * step, y: SKY * s + row * step, s, step, col: inner, row, what: INSIDE[`${inner}.${row}`] };
  }
  function colours(at) {  // crumbs have the colours of the block
    if (!picture) return ["#8a5f3a", "#7f8c8b"];
    const { data } = picture.getImageData(at.col * SIZE, SKY + at.row * SIZE, SIZE, SIZE);
    return Array.from({ length: 14 }, () => { const i = Math.floor(Math.random() * SIZE * SIZE) * 4; return `rgb(${data[i]} ${data[i + 1]} ${data[i + 2]})`; });
  }
  // a throw along an arc: shift, rise, turn; land – how far below the start it falls
  const arc = (x, y, dx, up, land, turn) => Array.from({ length: 17 }, (_, i) => {
    const k = i / 16;
    return { transform: `translate(${x + dx * k}px, ${y - up * 4 * k * (1 - k) + land * k * k}px) rotate(${turn * k}deg)` };
  });
  function crumbs(at, count, power) {
    if (calm.matches) return;
    for (const [i, colour] of colours(at).slice(0, count).entries()) {
      const size = at.s * (2 + (i % 3)), x = at.x + Math.random() * at.step, y = at.y + Math.random() * at.step * 0.6, bit = make("crumb", x, y, at.s);
      Object.assign(bit.style, { width: `${size}px`, height: `${size}px`, background: colour, boxShadow: `inset ${-at.s}px ${-at.s}px 0 rgb(0 0 0 / .3)` });
      play(bit, arc(x, y, (Math.random() - 0.5) * at.step * 3 * power, at.step * (0.5 + Math.random()) * power, at.step * 1.2, 180), { duration: 520 + Math.random() * 260 });
    }
  }
  function treasure(at) {
    const top = SKY * at.s - at.step * 0.8, side = Math.random() < 0.5 ? -1 : 1;
    if (typeof at.what === "number") {  // a nugget jumps out on the grass, bounces and fades away
      const gem = make("cell loot", at.x, at.y, at.s);
      gem.style.setProperty("--n", at.what);
      const x = at.x + side * at.step * 0.7;
      sound("gems", at, { late: true, wait: 0.05 });
      sound("tap", at, { late: true, wait: 0.31, up: 8, loud: 0.7 });
      play(gem, [{ transform: `translate(${at.x}px, ${at.y}px) scale(.5)` }, { transform: `translate(${(at.x + x) / 2}px, ${top - at.step * 1.4}px) scale(1.25)`, easing: "ease-in" }, { transform: `translate(${x}px, ${top}px)`, easing: "ease-out" },
        { transform: `translate(${x}px, ${top - at.step * 0.35}px)`, easing: "ease-in" }, { transform: `translate(${x}px, ${top}px)` }], { duration: 900, easing: "ease-out" },
      () => play(gem, [{ opacity: 1 }, { opacity: 1, offset: 0.8 }, { opacity: 0 }], { duration: 2200 }));
    } else if (at.what === "bug") {  // the bug climbs out and runs away over the grass
      const bug = make("icon i-bug", at.x, at.y, at.s), run = [];
      sound("boing", at, { late: true });
      sound("chirp", at, { late: true, wait: 0.45 });
      for (let i = 0; i <= 18; i++) run.push({ transform: `translate(${at.x + side * at.step * 0.5 * i}px, ${top - (i % 2) * at.s * 2}px) rotate(${i % 2 ? 6 : -6}deg)`, opacity: i > 15 ? (18 - i) / 3 : 1 });
      play(bug, [{ transform: `translate(${at.x}px, ${at.y}px)` }, { transform: `translate(${at.x}px, ${top - at.step}px)`, easing: "ease-in" }, { transform: `translate(${at.x}px, ${top}px)` }, { transform: `translate(${at.x}px, ${top}px) rotate(-8deg)` }, { transform: `translate(${at.x}px, ${top}px) rotate(8deg)` }, { transform: `translate(${at.x}px, ${top}px)` }],
        { duration: 1100, easing: "ease-out" }, () => { sound("patter", at, { loud: 0.8 }); play(bug, run, { duration: 2400 }); });
    }
  }
  function chest(at) {  // does not break: the lid opens and cubes fly out
    const lid = make("icon i-chest-open", at.x, at.y, at.s);
    cells.set(at.key, { el: lid, broken: true });
    sound("hit", at, { of: "wood", hand: true });
    sound("full", at, { late: true, wait: 0.05 });
    if (!calm.matches) for (const [i, colour] of ["#ffd36b", "#37b892", "#1b72b8", "#c0423b", "#9268cf", "#ffd36b", "#8fe0bd"].entries()) {
      const bit = make("crumb", at.x, at.y, at.s), x = at.x + at.step * 0.4, y = at.y;
      Object.assign(bit.style, { width: `${at.s * 5}px`, height: `${at.s * 5}px`, background: colour, boxShadow: `inset ${at.s}px ${at.s}px 0 rgb(255 255 255 / .45), inset ${-at.s}px ${-at.s}px 0 rgb(0 0 0 / .35)` });
      play(bit, arc(x, y, (i - 3) * at.step * 0.55, at.step * (2.6 + (i % 3) * 0.5), 0, (i - 3) * 60), { duration: 1000 + i * 60, delay: i * 45 });
    }
    setTimeout(() => { lid.remove(); cells.delete(at.key); }, 4500);
  }
  function hit(at) {
    if (at.what === "chest") { if (!cells.has(at.key)) chest(at); return; }
    const cell = cells.get(at.key) ?? { el: make("cell", at.x, at.y, at.s), step: 0 };
    if (cell.broken) return;
    cells.set(at.key, cell);
    clearTimeout(cell.timer);
    sound("hit", at, { of: matter(at), up: cell.step, hand: true });
    if (++cell.step <= 3) {
      cell.el.style.setProperty("--n", cell.step - 1);
      crumbs(at, 4, 0.7);
      cell.timer = setTimeout(() => { cell.el.remove(); cells.delete(at.key); }, 6000);  // not broken to the end – it heals
      return;
    }
    cell.broken = true;
    sound("burst", at, { of: matter(at), late: true });
    cell.el.style.setProperty("--n", 3);
    crumbs(at, 14, 1.3);
    if (!calm.matches) treasure(at);
    cell.timer = setTimeout(() => {
      const gone = () => { cell.el.remove(); cells.delete(at.key); };
      sound("grow", at, { loud: 0.4 });
      if (calm.matches) return gone();
      const place = `translate(${at.x}px, ${at.y}px)`;
      play(cell.el, [{ transform: `${place} scale(1)` }, { transform: `${place} scale(.1)`, offset: 0.55 }, { transform: `${place} scale(.35)`, offset: 0.75 }, { transform: `${place} scale(0)` }], { duration: 480 }, gone);
    }, 6500);
  }
  const release = () => { clearInterval(down); down = null; };
  let spot = null;
  function start(e) {
    if (e.button) return;
    spot = find(e);
    if (!spot) return;
    hit(spot);
    release();
    if (mouse) down = setInterval(() => { if (spot) hit(spot); }, 190);  // a long press
  }
  let mouse = false;
  ground.addEventListener("pointerdown", (e) => { mouse = e.pointerType === "mouse"; if (mouse) start(e); });
  ground.addEventListener("click", (e) => { if (!mouse) start(e); });  // a finger strikes by taps: the beginning of a scroll is not a blow
  ground.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    spot = find(e);
    aim ??= make("cell aim", 0, 0, 3);
    aim.hidden = !spot;
    if (!spot) return;
    aim.style.setProperty("--s", spot.s);
    aim.style.transform = `translate(${spot.x}px, ${spot.y}px)`;
  });
  ground.addEventListener("pointerleave", () => { release(); if (aim) aim.hidden = true; });
  for (const name of ["pointerup", "pointercancel"]) addEventListener(name, release);
  addEventListener("blur", release);
  addEventListener("resize", () => {  // the blocks have moved
    for (const cell of cells.values()) { clearTimeout(cell.timer); cell.el.remove(); }
    cells.clear();
  });
  ground.addEventListener("pointerenter", () => {  // the picture is already in the cache of the page, it is read only at the first touch
    const image = new Image();
    image.onload = () => {
      const sheet = document.createElement("canvas");
      [sheet.width, sheet.height] = [image.width, image.height];
      const g = sheet.getContext("2d", { willReadFrequently: true });
      g.drawImage(image, 0, 0);
      picture = g;
    };
    image.src = "/static/img/ground.png";
  }, { once: true });
}
