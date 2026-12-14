(() => {
  const STORAGE_KEY = "pb-theme";
  const root = document.documentElement;
  const toggleBtn = document.getElementById("theme-toggle");

  function resolveInitialTheme() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "light" || saved === "dark") return saved;
    } catch {}
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }

  function applyTheme(theme, persist) {
    root.setAttribute("data-theme", theme);
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, theme);
      } catch {}
    }
    if (toggleBtn) {
      const next = theme === "dark" ? "light" : "dark";
      toggleBtn.textContent = `${next} mode`;
      toggleBtn.setAttribute("aria-pressed", String(theme === "dark"));
    }
    window.dispatchEvent(new CustomEvent("pb:themechange", { detail: { theme } }));
  }

  applyTheme(resolveInitialTheme(), false);

  if (toggleBtn) {
    toggleBtn.addEventListener("click", () => {
      const current = root.getAttribute("data-theme") === "dark" ? "dark" : "light";
      applyTheme(current === "dark" ? "light" : "dark", true);
    });
  }
})();
