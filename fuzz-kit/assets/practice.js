// A practice page: answers stay in this browser and can be downloaded as a text file; the clock shows how long the session has left (Moscow time, ?now=11:40 to look at another moment).
(function () {
  "use strict";
  const main = document.getElementById("main"), KEY = `fuzz-day-${main.dataset.page}`, note = document.getElementById("saved");
  const fields = [...main.querySelectorAll("input[name], textarea[name], select[name]")];
  let kept = {};
  const read = () => { kept = JSON.parse(localStorage.getItem(KEY) ?? "{}"); };
  try { read(); } catch { note.textContent = "This browser does not keep answers. Download them before you close the page."; }
  const fill = () => { for (const f of fields) {
    if (f.type === "radio") f.checked = kept[f.name] === f.value; else if (f.type === "checkbox") f.checked = kept[f.name] === true; else if (f.value !== (kept[f.name] ?? "")) f.value = kept[f.name] ?? "";
  } };
  fill();
  const mark = () => main.querySelectorAll(".step").forEach((s) => s.classList.toggle("finished", s.querySelector(".done input").checked));
  main.addEventListener("input", (e) => {
    const f = e.target; if (!f.name) return;
    try { read(); } catch { /* reason: the line below reports a closed storage */ }  // another tab may have saved something since
    kept[f.name] = f.type === "checkbox" ? f.checked : f.value;
    try { localStorage.setItem(KEY, JSON.stringify(kept)); note.textContent = "Saved in this browser."; } catch { note.textContent = "Not saved: this browser does not keep answers. Download them before you close the page."; }
    mark();
  });
  mark();
  window.addEventListener("storage", (e) => { if (e.key !== KEY) return; try { read(); } catch { return; /* reason: broken data from elsewhere must not wipe the answers on the page */ } fill(); mark(); });

  document.getElementById("save-answers").addEventListener("click", () => {
    const lines = [`Practice ${main.dataset.page.slice(9).replace(/^3([ab])$/, (_, x) => `3, part ${x === "a" ? 1 : 2}`)}. ${document.querySelector("h1").textContent}`, ""];
    for (const s of main.querySelectorAll(".step")) {
      const asks = [...s.querySelectorAll(".ask")]; if (!asks.length) continue;
      lines.push(`## ${s.querySelector("h3").textContent}`, "");
      for (const a of asks) {
        const picked = a.querySelector("input:checked"), order = [...a.querySelectorAll("select")];
        const text = order.length ? order.map((o) => `- Rank ${o.value || "–"}: ${o.dataset.label}`).join("\n") : a.matches("fieldset") ? picked?.value : a.querySelector("input, textarea").value.trim();
        lines.push(a.querySelector("legend, span").textContent, text || "(no answer)", "");
      }
    }
    const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown" })), download: `${main.dataset.page}-answers.md` });
    link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  });

  const minutes = (t) => { const [h, m] = t.split(":"); return h * 60 + +m; };
  const from = minutes(main.dataset.from), to = minutes(main.dataset.to), asked = /^([01]\d|2[0-3]):[0-5]\d$/.exec(new URLSearchParams(location.search).get("now") ?? "");
  const clock = document.getElementById("lesson-clock"), bar = document.getElementById("lesson-bar"), still = clock.textContent;
  const plan = []; let at = from;
  for (const s of main.querySelectorAll(".steps:first-of-type > .step")) { if (plan.length && !s.closest("main > .steps")) break; plan.push({ el: s, from: at, to: at += +s.dataset.minutes }); }
  function show() {
    const d = new Date(Date.now() + 180 * 60000), t = asked ? minutes(asked[0]) : d.getUTCHours() * 60 + d.getUTCMinutes(), on = t >= from && t < to;
    for (const p of plan) p.el.classList.toggle("on-plan", t >= p.from && t < p.to);
    const step = plan.findIndex((p) => t >= p.from && t < p.to);
    clock.textContent = on ? `${to - t} min left. ${step < 0 ? "The rest is time to spare." : `By the plan this is step ${step + 1}.`}` : still;
    bar.style.setProperty("--done", on ? `${(100 * (t - from) / (to - from)).toFixed(1)}%` : "0%");
  }
  show(); if (!asked) setInterval(show, 15000);
})();
document.getElementById("theme").addEventListener("click", () => window.switchTheme());
