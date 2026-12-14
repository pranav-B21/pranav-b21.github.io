(() => {
  const STORAGE_KEY = "pb-theme";
  const BASE_KEY = "pb-base-theme";
  const VALID_THEMES = new Set(["light", "dark", "liverpool", "barca"]);
  const CLUB_MESSAGES = {
    liverpool: "YNWA · Anfield mode",
    barca: "Visca el Barça · Blaugrana mode",
  };

  const root = document.documentElement;
  const toggleBtn = document.getElementById("theme-toggle");
  const clubButtons = Array.from(document.querySelectorAll("[data-theme-pick]"));

  function systemDefault() {
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  function resolveInitialTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved && VALID_THEMES.has(saved)) return saved;
    } catch {}
    return systemDefault();
  }

  function getBaseTheme() {
    try {
      const saved = localStorage.getItem(BASE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {}
    return systemDefault();
  }

  function showClubWhisper(text) {
    const prev = document.querySelector(".club-whisper");
    if (prev) prev.remove();
    const el = document.createElement("span");
    el.className = "club-whisper";
    el.textContent = text;
    document.body.appendChild(el);
    el.addEventListener("animationend", () => el.remove(), { once: true });
    window.setTimeout(() => el.remove(), 2400);
  }

  function applyTheme(theme, persist, announce) {
    const safeTheme = VALID_THEMES.has(theme) ? theme : systemDefault();
    root.setAttribute("data-theme", safeTheme);

    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, safeTheme);
        if (safeTheme === "light" || safeTheme === "dark") {
          localStorage.setItem(BASE_KEY, safeTheme);
        }
      } catch {}
    }

    if (toggleBtn) {
      const isDarkSurface = safeTheme !== "light";
      const nextBase = isDarkSurface ? "light" : "dark";
      toggleBtn.textContent = `${nextBase} mode`;
      toggleBtn.setAttribute("aria-pressed", String(safeTheme === "dark"));
    }

    for (const btn of clubButtons) {
      const target = btn.getAttribute("data-theme-pick");
      const active = target === safeTheme;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    }

    window.dispatchEvent(new CustomEvent("pb:themechange", { detail: { theme: safeTheme } }));

    if (announce && CLUB_MESSAGES[safeTheme]) {
      showClubWhisper(CLUB_MESSAGES[safeTheme]);
      if (window.PB_STAGE?.pulse) {
        window.PB_STAGE.pulse(window.innerWidth * 0.5, window.innerHeight * 0.45, 160, -8.5);
      }
    }
  }

  applyTheme(resolveInitialTheme(), false, false);

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      const current = root.getAttribute("data-theme") || systemDefault();
      const next = current === "light" ? "dark" : "light";
      applyTheme(next, true, false);
    });
  }

  for (const btn of clubButtons) {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-theme-pick");
      const current = root.getAttribute("data-theme");
      if (current === target) {
        applyTheme(getBaseTheme(), true, false);
      } else {
        applyTheme(target, true, true);
      }
    });
  }

  // Keyboard shortcuts: type "ynwa" or "barca" anywhere on the page
  let keyBuf = "";
  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = (e.target && e.target.tagName) || "";
    if (tag === "INPUT" || tag === "TEXTAREA" || e.target?.isContentEditable) return;
    if (typeof e.key !== "string" || e.key.length !== 1) return;
    keyBuf = (keyBuf + e.key.toLowerCase()).slice(-8);
    if (keyBuf.endsWith("ynwa")) {
      keyBuf = "";
      applyTheme("liverpool", true, true);
    } else if (keyBuf.endsWith("barca")) {
      keyBuf = "";
      applyTheme("barca", true, true);
    }
  });
})();
