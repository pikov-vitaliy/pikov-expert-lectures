// slides.html: a slide keeps its 1920 by 1080 and is scaled to its card; “Present the slides” shows them one by one.
(function () {
  "use strict";
  const cards = [...document.querySelectorAll("main > .card")], body = document.body; let at = 0;
  const fit = () => document.querySelectorAll(".hold").forEach((h) => h.style.setProperty("--z", h.clientWidth / 1920));
  new ResizeObserver(fit).observe(document.getElementById("main")); fit();
  const go = (i) => { at = Math.max(0, Math.min(cards.length - 1, i)); cards.forEach((c, k) => c.classList.toggle("on", k === at)); if (!body.classList.contains("show")) cards[at].scrollIntoView(); fit(); };
  const show = (on) => {
    if (on) at = Math.max(0, cards.findIndex((c) => c.getBoundingClientRect().bottom > 120));
    body.classList.toggle("show", on); go(at);
    if (on) document.documentElement.requestFullscreen?.().catch(() => { /* reason: full screen may be refused; the slide still fills the window */ });
    else if (document.fullscreenElement) document.exitFullscreen();
  };
  document.getElementById("present").addEventListener("click", () => show(true));
  document.getElementById("leave").addEventListener("click", () => show(false));
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && body.classList.contains("show")) show(false); fit(); });
  document.addEventListener("keydown", (e) => {
    if (!body.classList.contains("show") || e.ctrlKey || e.altKey || e.metaKey) return;
    const to = { ArrowRight: at + 1, PageDown: at + 1, " ": at + 1, ArrowLeft: at - 1, PageUp: at - 1, Home: 0, End: cards.length - 1 }[e.key];
    if (e.key === "Escape") show(false); else if (to === undefined) return; else go(to);
    e.preventDefault();
  });
  document.addEventListener("click", (e) => { if (body.classList.contains("show") && e.target.closest("main > .card")) go(at + (e.clientX < innerWidth / 3 ? -1 : 1)); });
  const all = document.getElementById("text");
  all.addEventListener("click", () => { const on = all.getAttribute("aria-expanded") !== "true"; all.setAttribute("aria-expanded", on); all.textContent = on ? "Hide the text" : "Show the text"; document.querySelectorAll(".card > details").forEach((d) => { d.open = on; }); });
})();
