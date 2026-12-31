// The world of cubes: a decoration over plain text. It finds <div class="world" data-world="…"> and draws a scene in it.
// The state comes from #world-state, which the page updates itself. Without this script everything works the same.
(function () {
  "use strict";
  const hosts = [...document.querySelectorAll(".world[data-world]")];
  if (!hosts.length) return;
  const src = document.currentScript?.src || "/static/world.js";

  function read(old) {
    const el = document.getElementById("world-state");
    if (!el) return null;
    const d = el.dataset, count = (v) => Math.max(0, parseInt(v, 10) || 0);
    let stations = {};
    try { stations = d.stations ? JSON.parse(d.stations) : {}; } catch (e) {  // a broken list is not an empty one: the previous one stays
      console.warn("World: data-stations could not be parsed.", e.message);
      stations = old?.stations ?? {};
    }
    let crew = {};
    try { crew = d.crew ? JSON.parse(d.crew) : {}; } catch (e) { console.warn("World: data-crew could not be parsed.", e.message); crew = old?.crew ?? {}; }
    const now = { launch: d.launch ?? "", pack: d.package ?? "", stations, harnesses: count(d.harnesses), kits: count(d.kits), waiting: count(d.waiting), finds: count(d.finds), end: d.end ?? "", idle: !!d.head && !crew[d.head], head: d.head ?? "", crew };  // nobody took the first step: it waits and its station stands still
    return { ...now, key: JSON.stringify(now) };
  }

  import(new URL("world-scene.js", src).href).then(({ Scene }) => {
    const scenes = hosts.map((h) => new Scene(h, h.dataset.world));
    let state = null;
    const sync = () => {
      const next = read(state) ?? (state ? null : { launch: "", pack: "", stations: {}, harnesses: 0, kits: 0, waiting: 0, finds: 0, end: "", idle: false, head: "", crew: {}, key: "" });
      if (!next || next.key === state?.key) return;
      state = next;
      for (const s of scenes) s.apply(next);
    };
    sync();
    // the page replaces the whole #world-state, so the block around it has to be watched
    const around = document.getElementById("live") ?? document.getElementById("world-state")?.parentElement;
    if (around) new MutationObserver(sync).observe(around, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-launch", "data-package", "data-stations", "data-head", "data-crew", "data-harnesses", "data-kits", "data-waiting", "data-finds", "data-end"] });
    window.FuzzWorld = {  // for checks and screenshots
      scenes,
      pause() { for (const s of scenes) s.held = true; window.FuzzSound?.hush(); },
      play() { for (const s of scenes) { s.held = false; s.wake(); } },
      seek(seconds) { this.pause(); for (const s of scenes) { const n = Math.max(1, Math.round(seconds * 60)); for (let i = 0; i < n; i++) { s.step(seconds / n); s.draw(); } } },
    };
  }).catch((e) => console.warn("The world is not drawn, the page works without it.", e));
})();
