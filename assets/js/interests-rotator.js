// Slowly types through the rotating interests bank defined in SITE_CONFIG.interests.
// Preserves clickable links inside typed phrases and pauses on hover or when motion is paused.
(() => {
  const el = document.getElementById("interest-rotator");
  if (!el) return;

  const line = el.closest(".interest-line");
  const rawBank = window.SITE_CONFIG?.interests;
  if (!Array.isArray(rawBank) || !rawBank.length) return;

  // Normalize entries into arrays of { text, href? } segments
  const bank = rawBank
    .map((entry) => {
      if (typeof entry === "string") return [{ text: entry }];
      if (Array.isArray(entry)) {
        return entry
          .filter((seg) => seg && typeof seg.text === "string" && seg.text.length > 0)
          .map((seg) => ({ text: seg.text, href: seg.href || "" }));
      }
      return [];
    })
    .filter((segs) => segs.length > 0);

  if (!bank.length) return;

  const reducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function isPaused() {
    try {
      const saved = localStorage.getItem("pb-motion-paused");
      if (saved === "1") return true;
      if (saved === "0") return false;
    } catch {}
    return reducedMotion;
  }

  function totalLength(segs) {
    let n = 0;
    for (let i = 0; i < segs.length; i++) n += segs[i].text.length;
    return n;
  }

  function renderSlice(segs, count) {
    const frag = document.createDocumentFragment();
    let left = count;
    for (let i = 0; i < segs.length && left > 0; i++) {
      const seg = segs[i];
      const slice = seg.text.slice(0, left);
      left -= slice.length;
      if (seg.href) {
        const a = document.createElement("a");
        a.href = seg.href;
        a.target = "_blank";
        a.rel = "noreferrer";
        a.textContent = slice;
        frag.appendChild(a);
      } else {
        frag.appendChild(document.createTextNode(slice));
      }
    }
    el.textContent = "";
    el.appendChild(frag);
  }

  let idx = 0;
  let charCount = 0;
  let phase = "typing"; // "typing" | "holding" | "deleting" | "waiting"
  let hovered = false;
  let timer = 0;

  function schedule(ms) {
    clearTimeout(timer);
    timer = window.setTimeout(step, ms);
  }

  function syncStaticState() {
    if (!line) return;
    line.classList.toggle("is-paused", isPaused());
  }

  function step() {
    syncStaticState();
    const current = bank[idx];
    const len = totalLength(current);

    if (isPaused()) {
      // Show the complete current phrase cleanly when motion is paused
      if (charCount !== len) {
        charCount = len;
        renderSlice(current, charCount);
      }
      schedule(600);
      return;
    }

    if (document.hidden) {
      schedule(500);
      return;
    }

    // Don't erase out from under the visitor while they are hovering/clicking a link
    if (hovered && phase === "holding") {
      schedule(350);
      return;
    }

    if (phase === "typing") {
      charCount = Math.min(len, charCount + 1);
      renderSlice(current, charCount);
      if (charCount >= len) {
        phase = "holding";
        schedule(3200);
      } else {
        const ch = el.textContent.slice(-1);
        const pauseExtra = ch === "," || ch === "&" ? 85 : ch === " " ? 22 : 0;
        const jitter = Math.floor(Math.random() * 28);
        schedule(66 + jitter + pauseExtra);
      }
      return;
    }

    if (phase === "holding") {
      phase = "deleting";
      schedule(36);
      return;
    }

    if (phase === "deleting") {
      charCount = Math.max(0, charCount - 1);
      renderSlice(current, charCount);
      if (charCount <= 0) {
        idx = (idx + 1) % bank.length;
        phase = "waiting";
        schedule(460);
      } else {
        schedule(28);
      }
      return;
    }

    // "waiting"
    phase = "typing";
    schedule(90);
  }

  if (line) {
    line.addEventListener("pointerenter", () => {
      hovered = true;
    });
    line.addEventListener("pointerleave", () => {
      hovered = false;
    });
  }

  const motionBtn = document.getElementById("motion-toggle");
  if (motionBtn) {
    motionBtn.addEventListener("click", () => {
      window.setTimeout(() => {
        syncStaticState();
        step();
      }, 20);
    });
  }

  // Begin slowly typing the first interest on load (or display full line if paused)
  syncStaticState();
  if (isPaused()) {
    charCount = totalLength(bank[0]);
    renderSlice(bank[0], charCount);
  } else {
    charCount = 0;
    renderSlice(bank[0], 0);
    schedule(420);
  }
})();
