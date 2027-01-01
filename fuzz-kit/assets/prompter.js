// The prompter: arrows move between slides, the clock compares the time you have spoken with the plan.
// The window with the slides (slides.html?show) follows this page, and this page follows it.
(function () {
  "use strict";
  const get = (id) => document.getElementById(id), turns = [...document.querySelectorAll(".turn")], clock = get("clock"), pace = get("pace"), start = get("start"), size = get("size"), open = get("open"), state = get("state"), peek = get("peek");
  const titles = turns.map((e, k) => `Slide ${k + 1}. ${e.querySelector("h2").textContent}`);
  let at = 0, spent = 0, since = 0, link = null, slides = [], connected = false;
  try { link = new BroadcastChannel("fuzzing-day-slides"); } catch { /* reason: a browser without channels; the two windows are then turned separately */ }
  const now = () => spent + (since ? (Date.now() - since) / 1000 : 0), show = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  const tick = () => {
    const t = now(); clock.textContent = show(t);
    if (!since && !spent) return;
    const from = +turns[at].dataset.at, to = at + 1 < turns.length ? +turns[at + 1].dataset.at : 5400, off = t < from ? from - t : t > to ? to - t : 0;
    pace.textContent = Math.abs(off) < 20 ? "On time" : show(Math.abs(off)) + (off > 0 ? " ahead" : " behind");
  };
  const draw = () => {
    if (!slides.length) return;
    peek.hidden = false;
    [["this", at], ["then", at + 1]].forEach(([id, k]) => {
      const box = get(id), one = slides[k]?.cloneNode(true); box.replaceChildren(); box.parentElement.hidden = !one;
      if (one) { one.removeAttribute("id"); box.append(one); box.style.setProperty("--z", box.clientWidth / 1920); }
    });
  };
  const go = (i, move, told) => {
    at = Math.max(0, Math.min(turns.length - 1, i)); turns.forEach((e, k) => { e.classList.toggle("on", k === at); if (k === at) e.setAttribute("aria-current", "step"); else e.removeAttribute("aria-current"); });
    if (get("said").textContent !== titles[at]) get("said").textContent = titles[at];
    if (move) turns[at].scrollIntoView({ block: "start" });
    if (!told) link?.postMessage({ at });
    draw(); tick();
  };
  const joined = (on) => { if (on === connected) return; connected = on; open.textContent = on ? "Open the slides again" : "Open the slides"; open.className = on ? "plain" : "go"; state.textContent = on ? "Slides connected. You can control them from either window." : ""; };
  link?.addEventListener("message", (e) => {
    if (Number.isInteger(e.data.at)) { go(e.data.at, true, true); joined(true); } else if (e.data.open) { joined(true); link.postMessage({ at }); } else if (e.data.closed) joined(false);
  });
  open.addEventListener("click", () => {
    open.blur();
    if (!window.open("slides.html?show#" + turns[at].id, "fuzzing-day-slides", "popup,width=1280,height=760")) state.textContent = "Your browser blocked the new window. Allow pop-ups for this site and try again.";
    else if (!link) state.textContent = "This browser can’t keep the windows in sync. Change slides in each window separately.";
  });
  start.addEventListener("click", () => { if (since) { spent = now(); since = 0; } else since = Date.now(); start.textContent = since ? "Pause the clock" : "Go on"; tick(); });
  document.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || e.target.matches("input")) return;
    const to = { ArrowRight: at + 1, PageDown: at + 1, ArrowLeft: at - 1, PageUp: at - 1, Home: 0, End: turns.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault(); go(to, true);
  });
  turns.forEach((e, k) => e.addEventListener("click", () => go(k, false)));
  const scale = () => document.documentElement.style.setProperty("--say", size.value + "px");
  try { size.value = localStorage.getItem("prompter-size") || size.value; } catch { /* reason: storage may be closed; the size then lives until the page is closed */ }
  size.addEventListener("input", () => { scale(); try { localStorage.setItem("prompter-size", size.value); } catch { /* reason: the same */ } });
  addEventListener("resize", draw);
  new ResizeObserver(([e]) => document.documentElement.style.setProperty("--desk", e.target.offsetHeight + "px")).observe(document.querySelector(".desk"));
  // Once the mouse lets go of the slider, the keys belong to the slides again.
  size.addEventListener("pointerup", () => setTimeout(() => size.blur()));
  scale(); go(turns.findIndex((e) => e.id === location.hash.slice(1)), false, true); setInterval(tick, 1000); link?.postMessage({ ask: true });
  // The small pictures of the slides are taken from the page of the slides. Without them the prompter works as before.
  fetch("slides.html").then((r) => { if (!r.ok) throw new Error(`slides.html: ${r.status}`); return r.text(); }).then((text) => {
    const found = [...new DOMParser().parseFromString(text, "text/html").querySelectorAll(".hold > .sl")];
    if (found.length !== turns.length) throw new Error(`slides.html: ${found.length} slides, the prompter has ${turns.length}`);
    slides = found; draw();
  }).catch((e) => console.warn("No small pictures of the slides:", e.message));
})();
