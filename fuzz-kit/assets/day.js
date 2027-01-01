// The live timetable. Moscow time (UTC+3) whatever the clock of the computer says, and no calendar date: on any day it shows
// what would be going on now. The same minutes drive the workshop: the cart stands at the station of the current session.
// To look at another moment: ?now=10:15
(function () {
  "use strict";
  const list = document.getElementById("timetable-list"), scene = document.getElementById("world-state");
  if (!list) return;
  const ROAD = [["unpack", "09:30"], ["build", "11:00"], ["targets", "12:10"], ["harness", "12:40"], ["samples", "13:30"], ["trial", "15:00"], ["review", "16:00"], ["kit", "16:40"], ["folder", "17:40"]];
  const HAND = { unpack: "app", build: "polygon", targets: "model", harness: "model", samples: "model", trial: "polygon", review: "model", kit: "app", folder: "app" };  // who works at the station
  const minutes = (text) => { const [h, m] = text.split(":"); return h * 60 + +m; };
  const clock = (n) => `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
  const span = (n) => (n < 60 ? `${n} min` : `${Math.floor(n / 60)} h${n % 60 ? ` ${n % 60} min` : ""}`);
  const asked = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(new URLSearchParams(location.search).get("now") ?? "");
  const now = () => { if (asked) return minutes(asked[0]); const d = new Date(Date.now() + 180 * 60000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
  const rows = [...list.children].map((el) => ({ el, from: minutes(el.dataset.from), to: minutes(el.dataset.to), left: el.querySelector(".left"), bar: el.querySelector(".going") }));
  const START = rows[0].from, END = rows.at(-1).to;
  const said = document.getElementById("now-text"), bar = document.getElementById("day-bar"), road = document.querySelectorAll(".stations li");

  function show() {
    const t = now(), going = rows.find((r) => t >= r.from && t < r.to), next = rows.find((r) => t < r.from);
    for (const r of rows) {
      const on = r === going;
      r.el.classList.toggle("past", t >= r.to);
      r.el.classList.toggle("going-on", on);
      if (on) r.el.setAttribute("aria-current", "time"); else r.el.removeAttribute("aria-current");
      r.left.textContent = on ? `On now, ${span(r.to - t)} left` : "";
      r.bar.style.setProperty("--done", on ? `${((t - r.from) / (r.to - r.from) * 100).toFixed(1)}%` : "0%");
    }
    const name = (r) => r.el.querySelector("h3").textContent;
    said.textContent = t < START ? `It is ${clock(t)} in Moscow. The day starts at ${clock(START)}.`
      : t >= END ? `It is ${clock(t)} in Moscow. The day is over.`
      : going ? `It is ${clock(t)} in Moscow. On now: ${name(going)}.`
      : `It is ${clock(t)} in Moscow. Short break, back at ${clock(next.from)}, in ${span(next.from - t)}.`;
    bar.style.setProperty("--done", `${(Math.min(1, Math.max(0, (t - START) / (END - START))) * 100).toFixed(1)}%`);

    const at = t < START ? -1 : t >= END ? ROAD.length : ROAD.findLastIndex(([, from]) => t >= minutes(from));
    const states = Object.fromEntries(ROAD.map(([id], i) => [id, i < at ? "done" : i === at ? "now" : "ahead"]));
    const head = ROAD[at]?.[0] ?? "";
    Object.assign(scene.dataset, { stations: JSON.stringify(states), head, crew: going && head ? JSON.stringify({ [head]: HAND[head] }) : "{}", end: at === ROAD.length ? "folder" : "", launch: "day", package: "" });
    road.forEach((li) => { const state = states[li.dataset.station]; li.className = state; if (state === "now") li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current"); });
  }
  show();
  if (!asked) setInterval(show, 15000);
})();
document.getElementById("theme").addEventListener("click", () => window.switchTheme());
