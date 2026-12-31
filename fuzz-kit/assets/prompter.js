// The prompter: arrows move between slides, the clock compares the time you have spoken with the plan.
(function () {
  "use strict";
  const turns = [...document.querySelectorAll(".turn")], clock = document.getElementById("clock"), pace = document.getElementById("pace"), start = document.getElementById("start"), size = document.getElementById("size");
  let at = 0, spent = 0, since = 0;
  const now = () => spent + (since ? (Date.now() - since) / 1000 : 0), show = (s) => Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0");
  const tick = () => {
    const t = now(); clock.textContent = show(t);
    if (!since && !spent) return;
    const from = +turns[at].dataset.at, to = at + 1 < turns.length ? +turns[at + 1].dataset.at : 5400, off = t < from ? from - t : t > to ? to - t : 0;
    pace.textContent = Math.abs(off) < 20 ? "On time" : show(Math.abs(off)) + (off > 0 ? " ahead" : " behind");
  };
  const go = (i, move) => { at = Math.max(0, Math.min(turns.length - 1, i)); turns.forEach((e, k) => e.classList.toggle("on", k === at)); if (move) turns[at].scrollIntoView({ block: "start" }); tick(); };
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
  scale(); go(0, false); setInterval(tick, 1000);
})();
