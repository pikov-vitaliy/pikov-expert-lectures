"use strict";

// Тема по времени суток: с 20:00 до 07:00 по часам компьютера тёмная,
// днём светлая. Ручной выбор кнопкой ☾/☀ действует до ближайшей смены
// дня и ночи (07:00 или 20:00), затем снова тема по времени.
// Файл подключается в <head> без defer: тема ставится до отрисовки.
// Отдельный файл нужен из-за CSP script-src 'self' без 'unsafe-inline'.
(function initTheme(windowObject, documentObject) {
  const STORAGE_KEY = "theme";
  const root = documentObject.documentElement;
  // Выбор, который не удалось записать в localStorage (хранилище
  // заблокировано или переполнено). Действует на открытой странице до того
  // же срока и важнее записи в хранилище: она может быть старее.
  let unsavedChoice = null;
  // Таймер на ближайшие 07:00 или 20:00: тема меняется точно на границе.
  let boundaryTimer = 0;

  const themeNight = () => {
    const h = new Date().getHours();
    return h >= 20 || h < 7;
  };
  // Ближайшая смена дня и ночи по часам компьютера.
  const themeUntil = () => {
    const n = new Date();
    const b = new Date(n);
    const h = n.getHours();
    if (h >= 20) {
      b.setDate(b.getDate() + 1);
      b.setHours(7, 0, 0, 0);
    } else if (h < 7) {
      b.setHours(7, 0, 0, 0);
    } else {
      b.setHours(20, 0, 0, 0);
    }
    return b.getTime();
  };

  // Ручной выбор: {theme, until}. Прежний формат (просто "dark"/"light"),
  // повреждённая или истёкшая запись и запись со сроком позже ближайшей
  // смены дня и ночи считаются отсутствием выбора.
  function validTheme(choice) {
    if (
      choice &&
      (choice.theme === "dark" || choice.theme === "light") &&
      typeof choice.until === "number" &&
      choice.until > Date.now() &&
      choice.until <= themeUntil()
    ) {
      return choice.theme;
    }
    return null;
  }

  function manualTheme() {
    if (unsavedChoice) {
      const theme = validTheme(unsavedChoice);
      if (theme) return theme;
      unsavedChoice = null;
    }
    let raw = null;
    try {
      raw = windowObject.localStorage.getItem(STORAGE_KEY);
    } catch {
      return null;
    }
    if (raw === null) return null;
    let saved = null;
    try {
      saved = JSON.parse(raw);
    } catch {
      saved = null;
    }
    const theme = validTheme(saved);
    if (theme) return theme;
    try {
      windowObject.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Хранилище недоступно: просто действует тема по времени.
    }
    return null;
  }

  function applyTheme() {
    root.setAttribute(
      "data-theme",
      manualTheme() || (themeNight() ? "dark" : "light"),
    );
  }

  // Таймер срабатывает ровно на ближайшей границе. Если он пришёл чуть
  // раньше, пересчёт даст ту же тему, и таймер встанет на оставшиеся
  // миллисекунды.
  function scheduleBoundary() {
    windowObject.clearTimeout(boundaryTimer);
    boundaryTimer = windowObject.setTimeout(() => {
      applyTheme();
      scheduleBoundary();
    }, Math.max(0, themeUntil() - Date.now()));
  }

  function refreshTheme() {
    applyTheme();
    scheduleBoundary();
  }

  function toggleTheme() {
    const next = root.getAttribute("data-theme") === "dark" ? "light" : "dark";
    const choice = { theme: next, until: themeUntil() };
    root.setAttribute("data-theme", next);
    try {
      windowObject.localStorage.setItem(STORAGE_KEY, JSON.stringify(choice));
      unsavedChoice = null;
    } catch {
      // Записать не удалось: выбор держится в памяти открытой страницы
      // до того же срока.
      unsavedChoice = choice;
    }
  }

  refreshTheme();
  // Пока вкладка скрыта или компьютер спит, таймер может опоздать.
  // При возврате на вкладку и при показе страницы из кэша истории
  // тема пересчитывается, а таймер ставится заново.
  documentObject.addEventListener("visibilitychange", () => {
    if (documentObject.visibilityState === "visible") refreshTheme();
  });
  windowObject.addEventListener("pageshow", refreshTheme);
  // Таймер отсчитывает прошедшее время, а не показания часов. Если часы
  // компьютера перевели, он сработает не на той границе, поэтому раз
  // в минуту тема сверяется с часами, а таймер ставится заново.
  windowObject.setInterval(refreshTheme, 60 * 1000);
  documentObject.addEventListener("DOMContentLoaded", () => {
    const button = documentObject.getElementById("themeToggle");
    if (button) button.addEventListener("click", toggleTheme);
  });
})(window, document);
