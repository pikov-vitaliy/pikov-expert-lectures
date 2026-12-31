// slides.html: a slide keeps its 1920 by 1080 and is scaled to its card; “Present the slides” shows them one by one.
// slides.html?show is the window for the projector. It is opened from the prompter, and the two move together.
(function () {
  "use strict";
  const cards = [...document.querySelectorAll("main > .card")], body = document.body, leave = document.getElementById("leave"), second = new URLSearchParams(location.search).has("show");
  let at = 0, link = null;
  if (second) try { link = new BroadcastChannel("fuzzing-day-slides"); } catch { /* reason: a browser without channels; the slides then move on their own */ }
  const shown = () => body.classList.contains("show"), full = () => document.documentElement.requestFullscreen?.().catch(() => { /* reason: full screen may be refused; the slide still fills the window */ });
  const fit = () => document.querySelectorAll(".hold").forEach((h) => h.style.setProperty("--z", h.clientWidth / 1920));
  new ResizeObserver(fit).observe(document.getElementById("main")); fit();
  const go = (i, told) => {
    at = Math.max(0, Math.min(cards.length - 1, i)); cards.forEach((c, k) => c.classList.toggle("on", k === at));
    if (!shown()) cards[at].scrollIntoView(); else if (!told) link?.postMessage({ at });
    if (second) history.replaceState(null, "", "#" + cards[at].querySelector(".sl").id);
    fit();
  };
  const show = (on) => {
    if (on) at = Math.max(0, cards.findIndex((c) => c.getBoundingClientRect().bottom > 120));
    body.classList.toggle("show", on); go(at);
    if (on) full(); else if (document.fullscreenElement) document.exitFullscreen();
  };
  link?.addEventListener("message", (e) => {
    if (Number.isInteger(e.data.at)) go(e.data.at, true); else if (e.data.ask) link.postMessage({ at });
  });
  document.getElementById("present").addEventListener("click", () => show(true));
  leave.addEventListener("click", () => { leave.blur(); if (second) full(); else show(false); });
  document.addEventListener("fullscreenchange", () => { const on = !!document.fullscreenElement; if (second) leave.hidden = on; else if (!on && shown()) show(false); fit(); });
  document.addEventListener("keydown", (e) => {
    if (!shown() || e.ctrlKey || e.altKey || e.metaKey || e.key === " " && e.target.closest("button")) return;
    if (e.code === "KeyF") { if (document.fullscreenElement) document.exitFullscreen(); else full(); e.preventDefault(); return; }
    const to = { ArrowRight: at + 1, PageDown: at + 1, " ": at + 1, ArrowLeft: at - 1, PageUp: at - 1, Home: 0, End: cards.length - 1 }[e.key];
    if (e.key === "Escape" && !second) show(false); else if (to === undefined) return; else go(to);
    e.preventDefault();
  });
  document.addEventListener("click", (e) => { if (shown() && e.target.closest("main > .card")) go(at + (e.clientX < innerWidth / 3 ? -1 : 1)); });
  const all = document.getElementById("text");
  all.addEventListener("click", () => { const on = all.getAttribute("aria-expanded") !== "true"; all.setAttribute("aria-expanded", on); all.textContent = on ? "Hide the text" : "Show the text"; document.querySelectorAll(".card > details").forEach((d) => { d.open = on; }); });
  if (second) {
    leave.textContent = "Full screen"; body.classList.add("show");
    go(cards.findIndex((c) => c.querySelector(".sl").id === location.hash.slice(1)), true);
    link?.postMessage({ open: true }); addEventListener("pagehide", () => link?.postMessage({ closed: true }));
  }
})();
