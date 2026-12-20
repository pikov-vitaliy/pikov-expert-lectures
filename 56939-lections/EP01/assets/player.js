(() => {
  "use strict";

  // Colour theme: the head script picks light or dark by the local time of day; a manual
  // choice holds until the next day/night boundary (07:00 or 20:00).
  const THEME_KEY = "ep01-theme";
  const root = document.documentElement;

  function nextBoundary(now) {
    const next = new Date(now);
    const hour = now.getHours();
    if (hour < 7) next.setHours(7, 0, 0, 0);
    else if (hour < 20) next.setHours(20, 0, 0, 0);
    else { next.setDate(next.getDate() + 1); next.setHours(7, 0, 0, 0); }
    return next.getTime();
  }

  function setupTheme() {
    const toolbar = document.querySelector(".slide-controls");
    if (!toolbar) return;
    const button = document.createElement("button");
    button.type = "button";
    button.id = "theme-toggle";
    button.className = "icon-button theme-toggle";
    const paint = () => {
      const dark = root.getAttribute("data-theme") === "dark";
      button.textContent = dark ? "☀" : "☾";
      button.setAttribute("aria-label", dark ? "Switch to the light theme" : "Switch to the dark theme");
      button.title = button.getAttribute("aria-label");
    };
    let manualUntil = 0;
    try {
      const saved = JSON.parse(localStorage.getItem(THEME_KEY) || "null");
      if (saved && saved.until > Date.now()) manualUntil = saved.until;
    } catch (_) { /* причина: хранилище может быть отключено или запись повреждена – тогда действует время суток */ }
    button.addEventListener("click", () => {
      const theme = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
      root.setAttribute("data-theme", theme);
      manualUntil = nextBoundary(new Date());
      try { localStorage.setItem(THEME_KEY, JSON.stringify({ theme, until: manualUntil })); } catch (_) { /* причина: хранилище может быть отключено (приватный режим); тема всё равно переключена, выбор просто не запомнится */ }
      paint();
    });
    // At 07:00 and 20:00 an open page follows the time of day, as on a fresh load.
    let timer = 0;
    const follow = () => {
      clearTimeout(timer);
      const now = new Date();
      if (manualUntil <= now.getTime()) {
        root.setAttribute("data-theme", themeAt(now));
        paint();
      }
      timer = setTimeout(follow, Math.max(1000, nextBoundary(now) - now.getTime() + 1000));
    };
    document.addEventListener("visibilitychange", () => { if (!document.hidden) follow(); });
    paint();
    toolbar.append(button);
    follow();
  }

  function themeAt(date) {
    const hour = date.getHours();
    return hour >= 20 || hour < 7 ? "dark" : "light";
  }

  // Lecture recording: one audio element serves both a single slide and the whole episode.
  const data = window.EP01_DATA;
  const audioData = data && data.audio;

  function clock(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const h = Math.floor(total / 3600), m = Math.floor(total % 3600 / 60), s = total % 60;
    const two = n => String(n).padStart(2, "0");
    return h ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`;
  }

  // Index of the slide that is playing at time t of the whole episode.
  function slideAt(starts, t) {
    let index = 0;
    for (let i = 0; i < starts.length; i += 1) if (t + 0.05 >= starts[i]) index = i;
    return index;
  }

  function setupAudio(deck) {
    if (!audioData || !audioData.full || !Array.isArray(audioData.slides) || audioData.slides.length !== deck.slides.length) return;
    const starts = audioData.slides.map(slide => Number(slide.start));
    const audio = new Audio();
    audio.preload = "none";
    // pendingTime: position in the whole lecture requested before its metadata arrived.
    const state = { mode: null, slide: -1, pendingTime: null, dragging: false, lastTime: 0 };

    const controls = document.createElement("div");
    controls.className = "listen-controls";
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Lecture recording");
    const play = document.createElement("button");
    play.type = "button";
    play.id = "listen-toggle";
    play.className = "listen-toggle";
    const seek = document.createElement("input");
    seek.type = "range";
    seek.id = "listen-seek";
    seek.min = "0";
    seek.max = String(Math.round(audioData.full.duration));
    seek.step = "1";
    seek.value = "0";
    seek.setAttribute("aria-label", "Position in the lecture recording");
    const time = document.createElement("span");
    time.id = "listen-time";
    time.className = "listen-time";
    const status = document.createElement("span");
    status.id = "listen-status";
    status.className = "listen-status";
    status.setAttribute("role", "status");
    controls.append(play, seek, time, status);
    const toolbarInner = document.querySelector(".toolbar-inner");
    toolbarInner.insertBefore(controls, toolbarInner.querySelector(".slide-controls"));

    const slideButtons = deck.slides.map((section, index) => {
      const row = document.createElement("div");
      row.className = "slide-listen";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "listen-slide";
      button.dataset.slide = String(index + 1);
      button.addEventListener("click", () => toggleSlide(index));
      row.append(button);
      const notes = section.querySelector(".speaker-notes");
      section.insertBefore(row, notes);
      return button;
    });

    function paint() {
      const playing = !audio.paused && !audio.ended && !audio.error;
      const full = state.mode === "full" && playing;
      play.textContent = full ? "❚❚ Pause lecture" : "▶ Listen to the lecture";
      play.setAttribute("aria-pressed", String(full));
      const total = Number(audioData.full.duration);
      const position = state.mode === "full" ? (state.pendingTime != null ? state.pendingTime : audio.currentTime) : starts[deck.current()];
      if (state.mode !== "full" && !state.dragging) seek.value = String(Math.floor(position));
      time.textContent = `${clock(position)} / ${clock(total)}`;
      slideButtons.forEach((button, index) => {
        const active = state.mode === "slide" && state.slide === index && playing;
        const length = clock(audioData.slides[index].duration);
        button.textContent = active ? `❚❚ Pause · ${length}` : `▶ Listen · ${length}`;
        button.setAttribute("aria-pressed", String(active));
        button.setAttribute("aria-label", active ? `Pause slide ${index + 1}` : `Listen to slide ${index + 1}, ${length}`);
      });
    }

    function load(mode, src) {
      const same = state.mode === mode && audio.dataset.src === src;
      if (same && !audio.error) return;
      state.mode = mode;
      if (!same) { state.pendingTime = null; state.lastTime = 0; }   // a retry of the same file keeps the requested position
      audio.dataset.src = src;
      audio.src = new URL(src, window.location.href).href;
    }

    function start() {
      status.textContent = "";
      const attempt = audio.play();
      if (attempt && typeof attempt.catch === "function") attempt.catch(error => {
        if (error && error.name === "AbortError") return;
        status.textContent = audio.error ? "The recording could not be loaded." : "Playback did not start. Press the button again.";
        paint();
      });
    }

    function toggleFull() {
      if (state.mode === "full" && !audio.paused && !audio.error) { audio.pause(); return; }
      if (state.mode !== "full" || audio.error) {
        const retry = state.mode === "full" ? state.pendingTime : null;
        load("full", audioData.full.src);
        seekTo(retry != null ? retry : starts[deck.current()]);
      } else if (state.pendingTime != null && audio.readyState >= 1) {
        seekTo(state.pendingTime);   // a position kept after a failure is applied before playing on
      }
      start();
    }

    function toggleSlide(index) {
      if (state.mode === "slide" && state.slide === index && !audio.paused && !audio.error) { audio.pause(); return; }
      if (!(state.mode === "slide" && state.slide === index) || audio.error) {
        load("slide", audioData.slides[index].src);
        state.slide = index;
      }
      if (audio.ended) audio.currentTime = 0;
      if (deck.current() !== index) deck.goTo(index, { source: "audio" });
      start();
    }

    // Moves the whole-lecture recording; before its metadata arrive the latest request is kept.
    function seekTo(seconds) {
      state.lastTime = seconds;   // a failure before the seek completes resumes at the requested place
      if (audio.readyState >= 1 && !audio.error) { audio.currentTime = seconds; state.pendingTime = null; }
      else state.pendingTime = seconds;
      if (!state.dragging) seek.value = String(Math.floor(seconds));
    }

    function seekFull(seconds) {
      if (state.mode !== "full") load("full", audioData.full.src);
      seekTo(seconds);
      const index = slideAt(starts, seconds);
      if (index !== deck.current()) deck.goTo(index, { source: "audio" });
      paint();
    }

    audio.addEventListener("loadedmetadata", () => {
      if (state.pendingTime != null) { audio.currentTime = state.pendingTime; state.pendingTime = null; }
    });
    audio.addEventListener("timeupdate", () => {
      // Until a requested position is applied, currentTime is stale: neither the slider nor the deck follows it.
      if (state.mode === "full" && state.pendingTime == null && !audio.seeking) {
        if (!state.dragging) seek.value = String(Math.floor(audio.currentTime));
        if (audio.currentTime > 0) state.lastTime = audio.currentTime;   // the place to resume from after a failure
        const index = slideAt(starts, audio.currentTime);
        if (!audio.paused && index !== deck.current()) deck.goTo(index, { source: "audio" });
      }
      paint();
    });
    ["play", "pause", "ended"].forEach(name => audio.addEventListener(name, paint));
    audio.addEventListener("error", () => {
      if (!audio.getAttribute("src")) return;
      status.textContent = "The recording could not be loaded.";
      // A retry of the whole lecture resumes where it stopped unless the listener has chosen another place.
      if (state.mode === "full" && state.pendingTime == null) state.pendingTime = state.lastTime;
      audio.pause();
      paint();
    });

    play.addEventListener("click", toggleFull);
    seek.addEventListener("input", () => seekFull(Number(seek.value)));
    // While the slider is held, playback does not move it; keyboard changes end with "change".
    seek.addEventListener("pointerdown", () => { state.dragging = true; });
    ["pointerup", "pointercancel", "change", "blur"].forEach(name => seek.addEventListener(name, () => { state.dragging = false; }));
    // Manual navigation moves the whole-lecture recording to that slide, playing or paused.
    document.addEventListener("ep01:slidechange", event => {
      if (event.detail.source === "audio") return;
      if (state.mode === "full") seekTo(starts[event.detail.index]);
      else if (state.mode === "slide" && !audio.paused && state.slide !== event.detail.index) audio.pause();
      paint();
    });
    const duration = document.getElementById("deck-duration");
    if (duration) duration.textContent = `${deck.slides.length} slides · Recording ${clock(audioData.full.duration)}`;
    paint();
    window.EP01_AUDIO = Object.freeze({ audio, slideAt: t => slideAt(starts, t), starts: starts.slice() });
  }

  // The sticky toolbar grows when the player wraps on narrow screens: slides scrolled into view
  // must start below it, so the scroll padding follows its real height.
  function followToolbarHeight() {
    const toolbar = document.querySelector(".toolbar");
    if (!toolbar || typeof ResizeObserver !== "function") return;
    new ResizeObserver(() => {
      root.style.scrollPaddingTop = `${Math.ceil(toolbar.getBoundingClientRect().height) + 12}px`;
    }).observe(toolbar);
  }

  function init() {
    setupTheme();
    followToolbarHeight();
    if (window.EP01_DECK) setupAudio(window.EP01_DECK);
  }
  if (window.EP01_DECK) init();
  else document.addEventListener("ep01:ready", init, { once: true });
})();
