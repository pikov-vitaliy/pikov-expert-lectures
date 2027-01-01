"use strict";
// Sounds of the world: blows of the pick, crumbling blocks, the cart, the work of the stations, the opened chest. They are made here from noise and tones, there are no sound files.
// They follow what is seen: ground.js and the scene call play() at the moment of the contact. Off until the person presses the speaker in the header; the choice is kept in the browser.
{
  const KEY = "fuzz-day-sounds", LOUD = 1.15, LONG = 1.7, CONTACT = 0.045, LATE = 250, MOST = 18;  // the pick needs CONTACT seconds to come down; a blow that waited longer than LATE ms for the permission of the browser is silent
  const button = document.getElementById("sound"), calm = matchMedia("(prefers-reduced-motion: reduce)");
  let on = false, context = null, out = null, noise = null, turn = 0;  // turn – grows when everything is cut off
  const voices = new Set();  // what sounds now or is about to
  try { on = localStorage.getItem(KEY) === "on"; } catch { /* reason: browser storage is disabled, the sounds stay off until the button is pressed */ }
  const heard = [], last = new Map();  // the names of the last sounds, for checks; when each was played

  // ── Bricks: a stroke of noise and a tone. at – seconds of the context ──
  const env = (c, at, loud, rise, fall) => {  // fall – how long it dies away, down to silence
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud), at + rise);
    g.gain.exponentialRampToValueAtTime(0.0001, at + rise + fall);
    return g;
  };
  const hiss = (o, at, loud, dies, { type = "bandpass", from = 1000, to = from, q = 0.8, rise = 0.002 } = {}) => {
    const fall = dies * LONG, c = o.context, one = c.createBufferSource(), way = c.createBiquadFilter(), g = env(c, at, loud, rise, fall);
    if (noise?.sampleRate !== c.sampleRate) {
      noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    one.buffer = noise; one.loop = true;
    way.type = type; way.Q.value = q;
    way.frequency.setValueAtTime(from, at);
    way.frequency.exponentialRampToValueAtTime(to, at + rise + fall);
    one.connect(way).connect(g).connect(o);
    one.start(at, Math.random() * 0.6);
    one.stop(at + rise + fall + 0.02);
    o.end = Math.max(o.end ?? 0, at + rise + fall + 0.02);
  };
  const tone = (o, at, loud, dies, from, to = from, { type = "sine", rise = 0.003 } = {}) => {
    const fall = dies * LONG, c = o.context, one = c.createOscillator(), g = env(c, at, loud, rise, fall);
    one.type = type;
    one.frequency.setValueAtTime(from, at);
    one.frequency.exponentialRampToValueAtTime(to, at + rise + fall);
    one.connect(g).connect(o);
    one.start(at);
    one.stop(at + rise + fall + 0.02);
    o.end = Math.max(o.end ?? 0, at + rise + fall + 0.02);
  };
  const note = (o, at, loud, fall, ...all) => all.forEach((f, i) => { tone(o, at + i * 0.08, loud, fall, f, f, { type: "triangle" }); tone(o, at + i * 0.08, loud * 0.25, fall * 0.6, f * 2.01); });
  const any = (a, b) => a + Math.random() * (b - a);

  // ── What things are made of. k – the pitch: a little different every time, higher with every blow at the same block ──
  const MATTER = {
    dirt: (o, at, l, k) => { hiss(o, at, l * 0.9, 0.09, { type: "lowpass", from: 1100 * k, to: 380 }); tone(o, at, l * 0.8, 0.08, 150 * k, 62); },
    grass: (o, at, l, k) => { hiss(o, at, l * 0.55, 0.1, { from: 2300 * k, to: 1200, q: 0.6 }); MATTER.dirt(o, at, l * 0.75, k); },
    sand: (o, at, l, k) => { hiss(o, at, l * 0.75, 0.14, { from: 3600 * k, to: 1900, q: 0.5, rise: 0.012 }); tone(o, at, l * 0.45, 0.06, 120 * k, 65); },
    gravel: (o, at, l, k) => { for (let i = 0; i < 4; i++) hiss(o, at + i * 0.022, l * 0.65, 0.035, { from: any(1300, 3000) * k, q: 2 }); tone(o, at, l * 0.6, 0.07, 170 * k, 75); },
    stone: (o, at, l, k) => { hiss(o, at, l, 0.045, { from: 2700 * k, to: 1500, q: 1.3 }); tone(o, at, l * 0.45, 0.05, 1150 * k, 620 * k, { type: "square" }); tone(o, at, l * 0.8, 0.08, 210 * k, 90); },
    ore: (o, at, l, k) => { MATTER.stone(o, at, l * 0.8, k); for (const f of [2093, 3140, 4700]) tone(o, at, l * 0.16, 0.32, f * k); },
    wood: (o, at, l, k) => { hiss(o, at, l * 0.6, 0.04, { from: 1000 * k, to: 600, q: 1.6 }); tone(o, at, l, 0.09, 330 * k, 170 * k, { type: "triangle" }); tone(o, at, l * 0.3, 0.05, 720 * k); },
    metal: (o, at, l, k) => { hiss(o, at, l * 0.5, 0.02, { from: 5000, q: 0.7 }); for (const [f, a, d] of [[1240, 0.4, 0.2], [2105, 0.26, 0.26], [3390, 0.16, 0.16]]) tone(o, at, l * a, d, f * k); },
    leaf: (o, at, l, k) => { for (let i = 0; i < 3; i++) hiss(o, at + i * 0.03, l * 0.5, 0.07, { from: any(3000, 5200) * k, q: 0.5, rise: 0.008 }); tone(o, at, l * 0.4, 0.06, 240 * k, 130, { type: "triangle" }); },
    water: (o, at, l, k) => { hiss(o, at, l * 0.6, 0.22, { from: 900 * k, to: 2600, q: 0.7, rise: 0.015 }); for (const [w, f] of [[0.05, 420], [0.11, 620], [0.16, 510]]) tone(o, at + w, l * 0.32, 0.07, f * k, f * k * 1.7); },
  };
  const KINDS = [[/^(orered|oregold|oreblue|oregreen|violet|gem|glass|crystal)/, "ore"], [/^(grass|moss)/, "grass"], [/^sand/, "sand"], [/^gravel/, "gravel"], [/^(stone|deep|cobble|brick|grey|slab|plum|black)/, "stone"],
    [/^(rail|iron|steel|metal)/, "metal"], [/^(leaf|pine|gold|pink|crown|bush|lime|green)/, "leaf"], [/^(log|wood|plank|chest|roof|cream|yellow|ochre|red|blue|teal|box|parcel)/, "wood"], [/^water/, "water"]];
  const matter = (of = "dirt") => (MATTER[of] ? of : KINDS.find(([names]) => names.test(of))?.[1] ?? "dirt");

  // ── Sounds. l – loudness, k – pitch, one – what play() was given ──
  const SOUNDS = {
    hit: (o, at, l, k, one) => MATTER[matter(one.of)](o, at, l, k),
    burst(o, at, l, k, one) {  // the block gives way, then its crumbs fall
      const part = MATTER[matter(one.of)];
      part(o, at, l * 0.8, k * 0.72);
      tone(o, at, l * 0.8, 0.16, 130, 48);
      for (let i = 0; i < 8; i++) part(o, at + 0.05 + i * 0.045 + any(0, 0.03), l * 0.42 * (1 - i / 10), any(0.9, 1.7));
    },
    swing: (o, at, l) => hiss(o, at, l * 0.8, 0.05, { from: 500, to: 2300, q: 1.1, rise: 0.03 }),
    gems: (o, at, l) => note(o, at, l * 0.5, 0.4, 1046.5, 1318.5, 1568),
    pop: (o, at, l, k) => tone(o, at, l * 0.6, 0.07, 380 * k, 900 * k),
    tap: (o, at, l, k) => { tone(o, at, l * 0.6, 0.05, 520 * k, 330 * k, { type: "triangle" }); hiss(o, at, l * 0.25, 0.02, { from: 1500, q: 1 }); },
    collect: (o, at, l) => note(o, at, l * 0.4, 0.16, 784, 1174.7),
    grow: (o, at, l, k) => { tone(o, at, l * 0.5, 0.1, 170 * k, 420 * k); hiss(o, at, l * 0.2, 0.08, { from: 700, to: 1500 }); },
    hello(o, at, l, k, one) { const f = { app: 520, model: 700, polygon: 390 }[one.of] ?? 560; tone(o, at, l * 0.34, 0.08, f, f * 1.5, { type: "square", rise: 0.012 }); tone(o, at + 0.11, l * 0.34, 0.13, f * 1.25, f * 1.9, { type: "square", rise: 0.012 }); },
    chirp: (o, at, l, k) => { for (let i = 0; i < 3; i++) tone(o, at + i * 0.06, l * 0.24, 0.045, (1500 + i * 260) * k, (2100 + i * 260) * k, { type: "square", rise: 0.006 }); },
    patter: (o, at, l) => { for (let i = 0; i < 9; i++) hiss(o, at + i * 0.267, l * 0.3 * (i > 6 ? 0.4 : 1), 0.02, { from: any(2200, 3000), q: 3 }); },
    boing: (o, at, l) => { tone(o, at, l * 0.45, 0.13, 180, 560, { type: "triangle" }); tone(o, at + 0.12, l * 0.25, 0.14, 560, 300, { type: "triangle" }); },
    gasp: (o, at, l) => tone(o, at, l * 0.3, 0.22, 420, 980, { type: "square", rise: 0.03 }),
    // the cart and the parcel
    start: (o, at, l) => { for (const [w, k] of [[0, 1], [0.09, 0.8]]) MATTER.metal(o, at + w, l * 0.6, k); hiss(o, at + 0.05, l * 0.4, 0.35, { type: "lowpass", from: 300, to: 900, rise: 0.12 }); },
    rail: (o, at, l, k) => { MATTER.metal(o, at, l * 0.35, 0.62 * k); hiss(o, at, l * 0.55, 0.07, { type: "lowpass", from: 420 * k, to: 160 }); },
    arrive: (o, at, l) => { hiss(o, at, l * 0.3, 0.2, { from: 3200, to: 2300, q: 7, rise: 0.03 }); MATTER.metal(o, at + 0.06, l * 0.7, 0.7); },
    // what has happened to the launch
    done: (o, at, l) => note(o, at, l * 0.5, 0.3, 784, 1046.5),
    failed: (o, at, l) => { tone(o, at, l * 0.4, 0.24, 233, 220, { type: "square" }); tone(o, at + 0.24, l * 0.4, 0.42, 174.6, 155, { type: "square" }); hiss(o, at, l * 0.4, 0.5, { type: "lowpass", from: 700, to: 160 }); },
    ready: (o, at, l) => { MATTER.wood(o, at, l, 1.3); MATTER.wood(o, at + 0.09, l * 0.8, 1.7); note(o, at + 0.14, l * 0.3, 0.25, 1318.5); },
    assembled: (o, at, l) => { MATTER.wood(o, at, l, 0.7); MATTER.metal(o, at + 0.13, l * 0.6, 1.1); note(o, at + 0.22, l * 0.5, 0.36, 784, 987.8, 1174.7, 1568); },
    // the chest with the folder
    rattle: (o, at, l, k) => MATTER.wood(o, at, l * 0.6, k),
    open: (o, at, l) => { MATTER.wood(o, at, l * 1.2, 0.5); hiss(o, at, l * 0.7, 0.5, { type: "lowpass", from: 260, to: 2600, rise: 0.06 }); note(o, at + 0.08, l * 0.5, 0.7, 523.3, 659.3, 784, 1046.5, 1318.5); },
    rocket: (o, at, l) => tone(o, at, l * 0.16, 0.3, 620, 2100, { rise: 0.25 }),
    boom: (o, at, l) => { tone(o, at, l * 0.9, 0.3, 120, 40); hiss(o, at, l * 0.6, 0.35, { type: "lowpass", from: 1500, to: 220 }); for (let i = 0; i < 9; i++) hiss(o, at + 0.12 + any(0, 0.7), l * 0.16, 0.02, { from: any(3500, 7000), q: 2 }); },
    whoosh: (o, at, l) => hiss(o, at, l * 0.8, 0.25, { from: 260, to: 1800, q: 0.9, rise: 0.8 }),
    // stations at work
    fire: (o, at, l) => hiss(o, at, l * 0.7, 0.03, { from: any(500, 1800), q: 1.4 }),
    press: (o, at, l, k) => { MATTER.metal(o, at, l * 0.5, 0.55 * k); tone(o, at, l * 0.7, 0.07, 110, 60); },
    lock: (o, at, l) => { tone(o, at, l * 0.35, 0.03, 1750); tone(o, at + 0.05, l * 0.35, 0.04, 2340); },
    hammer: (o, at, l, k) => { MATTER.wood(o, at, l * 0.9, k); MATTER.metal(o, at, l * 0.4, 1.05 * k); },
    drop: (o, at, l) => tone(o, at, l * 0.4, 0.04, any(900, 1500), any(1700, 2400)),
    shot: (o, at, l) => { tone(o, at, l * 0.5, 0.05, any(300, 360), 130, { type: "triangle" }); hiss(o, at, l * 0.4, 0.03, { from: any(1900, 2600), q: 1.4 }); },
    quill: (o, at, l) => { for (let i = 0; i < 4; i++) hiss(o, at + i * 0.1, l * 0.3, 0.05, { from: 4200 + i * 300, q: 0.7, rise: 0.02 }); },
    stamp: (o, at, l) => { tone(o, at, l, 0.12, 150, 58); hiss(o, at, l * 0.5, 0.05, { type: "lowpass", from: 1400 }); },
    full: (o, at, l) => { for (let i = 0; i < 9; i++) tone(o, at + i * 0.05, l * 0.35, 0.09, 392 * 2 ** (i / 9), undefined, { type: "triangle" }); },
  };
  const GAP = { rail: 0.09, tap: 0.05, fire: 0.05, drop: 0.05, collect: 0.06, grow: 0.12, hello: 0.2, chirp: 0.2, rattle: 0.08 };  // seconds between two of the same kind

  const way = (c, pan = 0) => {  // one sound: its place from left to right
    const side = c.createStereoPanner ? c.createStereoPanner() : c.createGain();
    if (side.pan) side.pan.value = Math.max(-0.8, Math.min(0.8, pan));
    return side;
  };
  const master = (c) => {  // together they never get louder than this
    const all = c.createGain(), limit = c.createDynamicsCompressor();
    all.gain.value = LOUD;
    Object.assign(limit.threshold, { value: -14 }); Object.assign(limit.ratio, { value: 8 }); Object.assign(limit.attack, { value: 0.002 }); Object.assign(limit.release, { value: 0.12 });
    all.connect(limit).connect(c.destination);
    return all;
  };
  const sing = (o, name, at, one) => SOUNDS[name](o, at, 0.5 * (one.loud ?? 1), any(0.95, 1.06) * (1 + (one.up ?? 0) * 0.07), one);

  const wake = () => {  // a page may sound only after a click or a key
    if (!on || !window.AudioContext) return;  // a browser without sounds: everything else works
    context ??= new AudioContext();
    out ??= master(context);
    if (context.state !== "running") context.resume().catch(() => {});  // reason: the browser has refused, the next click asks again
  };
  for (const gesture of ["pointerdown", "pointerup", "keydown"]) document.addEventListener(gesture, wake, { capture: true, passive: true });

  function play(name, one = {}) {  // hand – a blow of the person: the pick is drawn, the sound comes when it lands, and it waits a moment for the permission of the browser
    if (!on || document.hidden) return false;
    const begin = () => {
      const now = context.currentTime, gap = one.hand ? 0 : GAP[name] ?? 0;
      if (now - (last.get(name) ?? -9) < gap || (voices.size >= MOST && !one.hand && !one.late)) return false;
      last.set(name, now);
      const o = way(context, one.pan), at = now + 0.004 + (one.hand || one.late ? CONTACT : 0) + (one.wait ?? 0);
      o.connect(out);
      if (one.hand) sing(o, "swing", now + 0.002, { loud: 0.5 });
      sing(o, name, at, one);
      o.scene = !!one.scene;
      voices.add(o);
      setTimeout(() => { voices.delete(o); o.disconnect(); }, (o.end - now) * 1000 + 100);  // its place is free as soon as it has died away
      heard.push(one.of ? `${name}:${matter(one.of)}` : name);
      if (heard.length > 200) heard.shift();
      return true;
    };
    if (context?.state === "running") return begin();
    if (!context || !(one.hand || one.late || one.touch)) return false;
    const asked = performance.now(), ours = turn;
    context.resume().then(() => { if (on && ours === turn && performance.now() - asked < LATE) begin(); }, () => {});
    return false;
  }

  const hush = (scene = false) => { turn++; for (const o of [...voices]) if (!scene || o.scene) { voices.delete(o); o.disconnect(); } };  // scene – only what the scene plays, the ground below it goes on. Also what is planned for the next second
  document.addEventListener("visibilitychange", () => { if (document.hidden) hush(); });

  // ── The pick in the hand: it goes up and comes down on the block ──
  let hand = null, move = null, held = false, place = [0, 0];
  const follow = (e) => { place = [e.clientX, e.clientY]; held = e.pointerType === "mouse" && (e.buttons & 1) === 1; if (hand && !hand.hidden) put(); };
  const put = () => { hand.style.left = `${place[0] - 4}px`; hand.style.top = `${place[1] - 4}px`; };
  for (const name of ["pointerdown", "pointermove", "pointerup"]) addEventListener(name, follow, { capture: true, passive: true });
  function swing() {
    if (calm.matches || !document.body.animate) return;
    if (!hand) {
      hand = document.createElement("i");
      hand.className = "swing";
      hand.setAttribute("aria-hidden", "true");
      document.body.append(hand);
    }
    hand.hidden = false;
    put();
    document.documentElement.classList.add("striking");
    move?.cancel();
    const turn = (deg, offset, up = 0) => ({ transform: `translateY(${-up}px) rotate(${deg}deg)`, offset });  // up – the tip comes down on the very point of the click
    move = hand.animate([turn(46, 0), turn(-14, 0.23, 20), turn(-14, 0.36, 20), turn(held ? 46 : 8, 0.85), turn(held ? 46 : 0, 1)], { duration: 196, fill: "forwards" });
    move.onfinish = () => {  // while the button is held, the pick waits for the next blow
      const rest = () => { hand.hidden = true; document.documentElement.classList.remove("striking"); };
      if (held) move.after = setTimeout(() => { if (move.playState === "finished") rest(); }, 120); else rest();
    };
  }

  const show = () => button?.setAttribute("aria-pressed", String(on));
  button?.addEventListener("click", () => {
    on = !on;
    try { localStorage.setItem(KEY, on ? "on" : "off"); } catch { /* reason: the same storage, the choice lasts until another page */ }
    show();
    if (on) { wake(); play("done", { touch: true }); } else hush();
  });
  show();
  window.FuzzSound = {
    play: (name, one = {}) => { if (one.hand) swing(); return play(name, one); }, matter, hush, names: Object.keys(SOUNDS), matters: Object.keys(MATTER),
    state: () => ({ on, running: context?.state === "running", voices: voices.size, heard: [...heard] }),  // for checks
    render: async (name, one = {}, seconds = 3) => { const c = new OfflineAudioContext(1, 44100 * seconds, 44100); sing(master(c), name, 0.01, one); return (await c.startRendering()).getChannelData(0); },
  };
}
