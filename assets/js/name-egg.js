(() => {
  const TOTAL_EGGS = 5;
  const FOUND_KEY = "pb-eggs-found";

  function loadFound() {
    try {
      const raw = sessionStorage.getItem(FOUND_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(parsed) ? parsed : []);
    } catch {
      return new Set();
    }
  }

  function saveFound(set) {
    try {
      sessionStorage.setItem(FOUND_KEY, JSON.stringify([...set]));
    } catch {}
  }

  const found = loadFound();
  let celebratedAll = found.size >= TOTAL_EGGS;

  function recordDiscovery(id, origin) {
    const prevSize = found.size;
    found.add(id);
    if (found.size !== prevSize) saveFound(found);
    const justCompletedAll = !celebratedAll && found.size >= TOTAL_EGGS;
    if (justCompletedAll) {
      celebratedAll = true;
      // Subtle celebratory ripple cascade across the background grid
      if (window.PB_STAGE?.pulse) {
        const cx = origin ? origin.x : window.innerWidth * 0.5;
        const cy = origin ? origin.y : window.innerHeight * 0.4;
        window.setTimeout(() => window.PB_STAGE.pulse(cx, cy, 180, -9.5), 140);
        window.setTimeout(
          () => window.PB_STAGE.pulse(window.innerWidth * 0.3, window.innerHeight * 0.5, 130, -6.5),
          320
        );
        window.setTimeout(
          () => window.PB_STAGE.pulse(window.innerWidth * 0.7, window.innerHeight * 0.5, 130, -6.5),
          460
        );
      }
    }
    return { count: found.size, justCompletedAll };
  }

  function spawnWhisper(x, y, text) {
    const el = document.createElement("span");
    el.className = "egg-whisper";
    el.textContent = text;
    const clampedX = Math.max(84, Math.min(window.innerWidth - 84, x));
    const clampedY = Math.max(26, y - 8);
    el.style.left = `${clampedX}px`;
    el.style.top = `${clampedY}px`;
    document.body.appendChild(el);
    el.addEventListener("animationend", () => el.remove(), { once: true });
    window.setTimeout(() => el.remove(), 2500);
  }

  // ==========================================================================
  // 1. Physical 3-Click Egg Perched on Pranav's Name (Randomized Mode)
  // ==========================================================================
  const eggBtn = document.getElementById("name-egg");
  const toastEl = document.getElementById("egg-toast");

  if (eggBtn) {
    let clicks = 0;
    let hatching = false;
    let toastTimer = 0;
    let respawnTimer = 0;

    function triggerAnim(cls) {
      eggBtn.classList.remove("is-tap-1", "is-tap-2", "is-respawn");
      void eggBtn.offsetWidth;
      eggBtn.classList.add(cls);
    }

    function spawnFlecks(cx, cy, count, spread) {
      for (let i = 0; i < count; i++) {
        const el = document.createElement("span");
        el.className = "egg-fleck";
        const ang = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.7;
        const dist = spread * (0.45 + Math.random() * 0.75);
        const fx = Math.cos(ang) * dist;
        const fy = Math.sin(ang) * dist - spread * 0.25;
        const frot = `${Math.round((Math.random() - 0.5) * 260)}deg`;
        el.style.left = `${cx}px`;
        el.style.top = `${cy}px`;
        el.style.setProperty("--fx", `${fx.toFixed(1)}px`);
        el.style.setProperty("--fy", `${fy.toFixed(1)}px`);
        el.style.setProperty("--frot", frot);
        document.body.appendChild(el);
        el.addEventListener("animationend", () => el.remove(), { once: true });
        window.setTimeout(() => el.remove(), 700);
      }
    }

    function showToast(text) {
      if (!toastEl) return;
      window.clearTimeout(toastTimer);
      toastEl.textContent = text;
      toastEl.classList.add("is-visible");
      toastTimer = window.setTimeout(() => {
        toastEl.classList.remove("is-visible");
      }, 2400);
    }

    eggBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      if (hatching) return;

      const rect = eggBtn.getBoundingClientRect();
      const origin = {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };

      clicks += 1;

      if (clicks === 1) {
        eggBtn.dataset.stage = "1";
        eggBtn.title = "crack...";
        triggerAnim("is-tap-1");
        spawnFlecks(origin.x, origin.y, 3, 18);
        if (window.PB_STAGE?.pulse) {
          window.PB_STAGE.pulse(origin.x, origin.y, 64, -3.6);
        }
        return;
      }

      if (clicks === 2) {
        eggBtn.dataset.stage = "2";
        eggBtn.title = "one more...";
        triggerAnim("is-tap-2");
        spawnFlecks(origin.x, origin.y, 5, 24);
        if (window.PB_STAGE?.pulse) {
          window.PB_STAGE.pulse(origin.x, origin.y, 90, -6.0);
        }
        return;
      }

      // 3rd click: hatch & trigger a randomized background easter-egg action
      hatching = true;
      eggBtn.dataset.stage = "3";
      eggBtn.title = "";
      spawnFlecks(origin.x, origin.y, 12, 42);

      const result = window.PB_STAGE?.triggerEasterEgg
        ? window.PB_STAGE.triggerEasterEgg(null, origin)
        : null;
      const disc = recordDiscovery("name-egg", origin);

      if (result && result.label) {
        const suffix = disc.justCompletedAll
          ? ` · ✦ ${TOTAL_EGGS}/${TOTAL_EGGS} found`
          : ` · ${disc.count}/${TOTAL_EGGS}`;
        showToast(`↗ ${result.label}${suffix}`);
      }

      window.clearTimeout(respawnTimer);
      respawnTimer = window.setTimeout(() => {
        clicks = 0;
        hatching = false;
        eggBtn.dataset.stage = "0";
        eggBtn.title = "tap?";
        triggerAnim("is-respawn");
      }, 2600);
    });
  }

  // ==========================================================================
  // 2. Hidden Mode-Specific Easter Eggs Around the Site (a–d)
  // ==========================================================================
  const triggers = document.querySelectorAll("[data-egg-mode]");
  triggers.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const mode = btn.dataset.eggMode;
      const id = btn.dataset.eggId || mode;
      if (!mode || !window.PB_STAGE?.triggerEasterEgg) return;

      btn.classList.remove("is-triggered");
      void btn.offsetWidth;
      btn.classList.add("is-triggered");

      const rect = btn.getBoundingClientRect();
      const origin = {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };

      const result = window.PB_STAGE.triggerEasterEgg(mode, origin);
      const disc = recordDiscovery(id, origin);

      if (result && result.label) {
        const suffix = disc.justCompletedAll
          ? ` · ✦ ${TOTAL_EGGS}/${TOTAL_EGGS} found`
          : ` · ${disc.count}/${TOTAL_EGGS}`;
        spawnWhisper(origin.x, rect.top, `↗ ${result.label}${suffix}`);
      }
    });
  });
})();
