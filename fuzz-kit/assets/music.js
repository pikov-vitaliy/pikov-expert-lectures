"use strict";
// A cheerful tune while the agents work. It is composed for Fuzz Kit and played from the notes below, there are no sound files.
// Off until the person presses the note in the header, on any page. The end of a launch turns it off. The choice belongs to the tab: two open launches do not play over each other.
{
  const BEAT = 60 / 126, STEP = BEAT / 2, BAR = 8, LOUD = 0.16, AHEAD = 3;  // a bar is eight eighths; the sound is planned AHEAD seconds, a hidden tab wakes up rarely
  // One string is one bar: a note, "-" holds the previous one, "." is silence. After the colon – the chord, two if it changes in the middle.
  const VERSE = [
    "E5 - G5 C6 - G5 E5 . : C", "D5 - G5 B5 - G5 D5 . : G", "C5 - E5 A5 - E5 C5 D5 : Am", "A4 C5 F5 - E5 D5 C5 . : F",
    "E5 - G5 C6 - D6 C6 . : C", "B5 - G5 D5 - G5 B5 . : G", "A5 G5 F5 - G5 F5 D5 . : F G", "C5 . E5 G5 C6 - - . : C"];
  const CHORUS = [
    "A5 - - C6 A5 . F5 . : F", "B5 - - D6 B5 . G5 . : G", "G5 - B5 - E6 D6 B5 . : Em", "C6 - A5 . E5 . A5 . : Am",
    "F5 A5 C6 - A5 F5 . . : F", "G5 B5 D6 - B5 G5 . . : G", "E6 - D6 C6 - G5 E5 G5 : C", "D6 - B5 - C6 - - . : G C"];
  // A launch goes on for hours, so after the tune there is a quiet part without it
  const SONG = [[VERSE, true], [VERSE, true], [CHORUS, true], [VERSE, true], [CHORUS, false], [VERSE, false]].flatMap(([part, sung]) => part.map((bar) => [bar, sung]));
  const CHORDS = { C: ["C3", "G2", "E4 G4 C5"], G: ["G2", "D3", "D4 G4 B4"], Am: ["A2", "E3", "E4 A4 C5"], F: ["F2", "C3", "F4 A4 C5"], Em: ["E2", "B2", "E4 G4 B4"] };
  const HARNESS = ["G5", "C6", "E6"], FOLDER = ["C5", "E5", "G5", "C6", "G5", "C6", "E6"];

  const pitch = (note) => 440 * 2 ** (("C D EF G A B".indexOf(note[0]) + 12 * note[1] - 57) / 12);
  const tone = (out, type, note, at, length, loud) => {
    const { context } = out, voice = context.createOscillator(), level = context.createGain();
    voice.type = type;
    voice.frequency.value = pitch(note);
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(loud, at + 0.008);
    level.gain.setTargetAtTime(loud * 0.55, at + 0.01, 0.09);
    level.gain.setTargetAtTime(0, at + length * 0.85, 0.03);
    voice.connect(level).connect(out);
    voice.start(at);
    voice.stop(at + length + 0.2);
  };
  const tick = (out, at, loud) => {
    const { context } = out, size = Math.round(context.sampleRate * 0.03), noise = context.createBuffer(1, size, context.sampleRate), data = noise.getChannelData(0);
    for (let i = 0, seed = 1; i < size; i++) {  // the same noise every time: two renders of the tune are equal
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 1073741824 - 1) * (1 - i / size) ** 3;
    }
    const hit = context.createBufferSource(), level = context.createGain(), high = context.createBiquadFilter();
    hit.buffer = noise;
    high.type = "highpass";
    high.frequency.value = 6000;
    level.gain.value = loud;
    hit.connect(high).connect(level).connect(out);
    hit.start(at);
  };
  const playBar = (out, number, at) => {
    const [[tune, harmony], sung] = [SONG[number % SONG.length][0].split(" : "), SONG[number % SONG.length][1]];
    const notes = tune.split(" "), chords = harmony.split(" ");
    for (let i = 0; i < BAR; i++) {
      const when = at + i * STEP + (i % 2 ? STEP * 0.14 : 0), [root, fifth, triad] = CHORDS[chords[Math.floor((i * chords.length) / BAR)]].map((one) => one.split(" "));
      if (i % 4 === 0) tone(out, "triangle", i && chords.length === 1 ? fifth[0] : root[0], when, STEP * 1.6, 0.9);
      if (i % 4 === 2) for (const note of triad) tone(out, "triangle", note, when, STEP * 0.8, 0.22);
      if (!sung) tone(out, "triangle", triad[[0, 1, 2, 1][i % 4]], when, STEP, 0.3);
      if (i % 2) tick(out, when, 0.25);
      if (!sung || notes[i] === "-" || notes[i] === ".") continue;
      let length = 1;
      while (notes[i + length] === "-") length++;
      tone(out, "square", notes[i], when, STEP * length, 0.26);
    }
  };
  const plan = (context) => {  // the way out: soft top, common volume
    const out = context.createGain(), soft = context.createBiquadFilter();
    soft.type = "lowpass";
    soft.frequency.value = 3800;
    out.gain.value = LOUD;
    out.connect(soft).connect(context.destination);
    return out;
  };

  const KEY = "fuzz-day-music", button = document.getElementById("music");
  const TURN = 15_000, MISSES = 3;  // how often a page without the launch asks about it, and after how many failures in a row it gives up
  let context = null, out = null, bell = null, bar = 0, next = 0, timer = 0, signals = 0;
  const store = (value) => { try { sessionStorage.setItem(KEY, value); } catch { /* reason: browser storage is disabled, the choice lasts until going to another page */ } };
  const stored = () => { try { return (sessionStorage.getItem(KEY) ?? "off").split(" "); } catch { return ["off"]; } };  // reason: the same storage, then the music is off
  const read = () => {
    const d = document.getElementById("world-state")?.dataset;
    return { launch: d?.launch ?? "", made: Number(d?.made) || 0, end: d?.end ?? "", works: Boolean(d?.launch) && !d.end };  // made – of all packages: harnesses belong to the package on the scene
  };
  let was = read(), [chosen, follow = ""] = stored(), on = chosen === "on", misses = 0;  // follow – the launch whose end turns the music off, also from other pages

  const fill = () => {
    if (next < context.currentTime) next = context.currentTime + 0.05;  // the computer was asleep: go on, do not catch up
    for (; next < context.currentTime + AHEAD; next += BAR * STEP) playBar(out, bar++, next);
  };
  const start = () => {
    if (timer || !on) return;
    context ??= new AudioContext();
    if (context.state !== "running") {  // a page may play only after a click or a key, the listeners below come here again
      context.resume().then(start, () => {});
      return;
    }
    out = plan(context);
    next = 0;
    fill();
    timer = setInterval(fill, 1000);
  };
  const stop = () => {
    clearInterval(timer);
    timer = 0;
    for (const old of [out, bell]) if (old) {
      old.gain.setTargetAtTime(0, context.currentTime, 0.05);
      setTimeout(() => old.disconnect(), 400);
    }
    out = bell = null;
  };
  const signal = (notes) => {
    if (context?.state !== "running") return;
    signals++;
    const way = bell = plan(context);
    notes.forEach((note, i) => tone(way, "square", note, context.currentTime + 0.15 + i * 0.11, i === notes.length - 1 ? 0.5 : 0.11, 0.5));
    setTimeout(() => { way.disconnect(); if (bell === way) bell = null; }, 3000);
  };
  const turn = (value) => {
    on = value;
    misses = 0;
    follow = on && read().works ? read().launch : "";  // turned on after the end or away from a launch: it plays until the button is pressed again
    store(on ? `on ${follow}`.trim() : "off");
    button.setAttribute("aria-pressed", String(on));
    if (on) start(); else stop();
  };
  const look = () => {
    const now = read(), same = now.launch === was.launch;
    if (on && same && now.made > was.made) signal(HARNESS);
    if (was.works && !now.works) {
      const wanted = on;
      turn(false);  // nobody works any more, and the tune must not go on all night
      if (wanted && same && now.end === "folder") signal(FOLDER);
    }
    was = now;
    attend();
  };
  const attend = () => {  // the launch on the page is the one to follow
    if (!on || !was.works || was.launch === follow) return;
    follow = was.launch;
    store(`on ${follow}`);
  };
  const ask = async () => {  // the page does not show the followed launch: account, settings, packages
    if (!on || !follow || read().launch === follow) return;
    const about = follow;
    let end = null;
    try {
      const answer = await fetch(`/launches/${about}`, { redirect: "manual", headers: { "X-Fuzzkit-Refresh": "1" } });
      if (answer.ok) end = new DOMParser().parseFromString(await answer.text(), "text/html").getElementById("world-state")?.dataset.end ?? null;
    } catch { /* reason: no connection, it is counted below like any other answer without the state */ }
    if (!on || follow !== about) return;
    misses = end === null ? misses + 1 : 0;
    if (!end && misses < MISSES) return;
    turn(false);
    if (end === "folder") signal(FOLDER);
  };
  if (button) {
    button.addEventListener("click", () => turn(!on));
    for (const gesture of ["pointerup", "keydown"]) document.addEventListener(gesture, () => { if (on && !timer) start(); });
    const around = document.getElementById("live") ?? document.getElementById("world-state")?.parentElement;
    if (around) new MutationObserver(look).observe(around, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-end", "data-launch", "data-made", "data-works"] });
    around?.addEventListener("refresh-over", () => turn(false));  // the session has ended or the page is closed to the person: nobody will tell about the end of the launch
    if (on && follow && was.launch === follow && !was.works) turn(false);  // it ended while another page was opening
    attend();
    ask();
    setInterval(ask, TURN);
    button.setAttribute("aria-pressed", String(on));
    start();
  }
  window.FuzzMusic = { plan, playBar, bars: SONG.length, seconds: BAR * STEP, state: () => ({ on, playing: Boolean(timer), signals, silent: !out && !bell }) };  // for checks
}
