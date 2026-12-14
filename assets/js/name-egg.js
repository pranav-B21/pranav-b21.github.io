(() => {
  const TOTAL_EGGS = 5;
  const FOUND_KEY = "pb-eggs-found";
  const LAST_BLOCK_KEY = "pb-egg-last-block";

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

  function getLastBlockId() {
    try {
      return sessionStorage.getItem(LAST_BLOCK_KEY) || "";
    } catch {
      return "";
    }
  }

  function saveLastBlockId(id) {
    try {
      sessionStorage.setItem(LAST_BLOCK_KEY, id);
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
        window.setTimeout(() => window.PB_STAGE.pulse(cx, cy, 130, -5.5), 140);
        window.setTimeout(
          () => window.PB_STAGE.pulse(window.innerWidth * 0.3, window.innerHeight * 0.5, 100, -3.8),
          320
        );
        window.setTimeout(
          () => window.PB_STAGE.pulse(window.innerWidth * 0.7, window.innerHeight * 0.5, 100, -3.8),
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
  // 1. Physical 3-Click Egg Perched Randomly on Home Page Text
  // ==========================================================================
  const eggBtn = document.getElementById("name-egg");
  const toastEl = document.getElementById("egg-toast");
  const readingCol = document.querySelector("main.reading-col");

  if (eggBtn && readingCol) {
    const EXCLUDED_SELECTOR =
      "#name-egg, #egg-toast, #interest-rotator, #music-mount, #visitor-map-mount, .fx-burst, .fx-notes, .thumb-btn, [aria-hidden='true'], script, style, svg, noscript, canvas, dialog";
    const OBSTACLE_SKIP_SELECTOR =
      "#name-egg, #egg-toast, #music-mount, #visitor-map-mount, .fx-burst, .fx-notes, [aria-hidden='true'], script, style, svg, noscript, canvas, dialog";
    const BLOCK_SELECTOR = "h1, h2, p, li, .contact-bar";
    const EGG_BTN_W = 24;
    const EGG_CONTACT_Y = 22.4;

    const measureCtx = (() => {
      try {
        return document.createElement("canvas").getContext("2d");
      } catch {
        return null;
      }
    })();

    const sharedRange = document.createRange();
    let currentPerch = null; // { node, index, blockId, word, tilt }
    let clicks = 0;
    let hatching = false;
    let respawnTimer = 0;
    let resizeRaf = 0;

    // Move the egg to be a direct child of .reading-col so it can perch over
    // any text node on the home page without invalid button nesting.
    if (eggBtn.parentElement !== readingCol) {
      readingCol.appendChild(eggBtn);
      eggBtn.classList.add("is-placed");
    }

    function getGlyphTopOffset(style, ch, rectHeight) {
      const fontSize = parseFloat(style.fontSize) || 14;
      if (measureCtx) {
        const weight = style.fontWeight || "400";
        const family = style.fontFamily || "monospace";
        measureCtx.font = `${weight} ${fontSize}px ${family}`;
        const m = measureCtx.measureText(ch);
        if (
          typeof m.fontBoundingBoxAscent === "number" &&
          typeof m.actualBoundingBoxAscent === "number" &&
          m.fontBoundingBoxAscent > 0
        ) {
          const boxHeight = m.fontBoundingBoxAscent + (m.fontBoundingBoxDescent || 0);
          const scaleY = boxHeight > 0 ? rectHeight / boxHeight : 1;
          const raw = (m.fontBoundingBoxAscent - m.actualBoundingBoxAscent) * scaleY;
          return Math.max(0, Math.min(rectHeight * 0.65, raw));
        }
      }
      const isTall = /[A-Z0-9bdfhklti]/.test(ch);
      return fontSize * (isTall ? 0.22 : 0.42);
    }

    function getScaleForFontSize(fontSize) {
      if (fontSize >= 22) return 1;
      if (fontSize >= 13) return 0.92;
      return 0.84;
    }

    function isElementVisible(el) {
      if (!el) return false;
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || parseFloat(style.opacity) === 0) {
        return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }

    function collectObstacleRects() {
      const rects = [];
      const walker = document.createTreeWalker(readingCol, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        if (!node.nodeValue || !node.nodeValue.trim()) continue;
        const parent = node.parentElement;
        if (!parent || parent.closest(OBSTACLE_SKIP_SELECTOR)) continue;
        if (!isElementVisible(parent)) continue;
        sharedRange.selectNodeContents(node);
        const clientRects = sharedRange.getClientRects();
        for (let i = 0; i < clientRects.length; i++) {
          const r = clientRects[i];
          if (r.width <= 0 || r.height <= 0) continue;
          // Trim font box leading slightly to approximate actual glyph ink band
          const trimTop = r.height * 0.1;
          const trimBottom = r.height * 0.1;
          rects.push({
            left: r.left,
            right: r.right,
            top: r.top + trimTop,
            bottom: r.bottom - trimBottom,
          });
        }
      }

      const mediaEls = readingCol.querySelectorAll("img.org-mark, .thumb-btn");
      mediaEls.forEach((el) => {
        if (el.closest(OBSTACLE_SKIP_SELECTOR)) return;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          rects.push({ left: r.left, right: r.right, top: r.top, bottom: r.bottom });
        }
      });

      return rects;
    }

    function rectsOverlap(a, b) {
      return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    }

    function hasClearance(cx, glyphTop, scale, colRect, obstacles) {
      const halfW = 9.5 * scale;
      const clearanceBox = {
        left: cx - halfW,
        right: cx + halfW,
        top: glyphTop - (21 * scale + 4),
        bottom: glyphTop - 2.5,
      };
      // Keep the egg inside the top and horizontal bounds of the reading column
      if (clearanceBox.top < colRect.top + 2) return false;
      if (clearanceBox.left < colRect.left - 6 || clearanceBox.right > colRect.right + 6) return false;

      for (let i = 0; i < obstacles.length; i++) {
        if (rectsOverlap(clearanceBox, obstacles[i])) return false;
      }
      return true;
    }

    function extractWordAround(text, index) {
      let start = index;
      let end = index + 1;
      while (start > 0 && /[A-Za-z0-9'-]/.test(text[start - 1])) start--;
      while (end < text.length && /[A-Za-z0-9'-]/.test(text[end])) end++;
      return text.slice(start, end);
    }

    function getBlockId(el) {
      const block = el.closest(BLOCK_SELECTOR) || readingCol;
      if (!block.dataset.eggBlockId) {
        const allBlocks = readingCol.querySelectorAll(BLOCK_SELECTOR);
        for (let i = 0; i < allBlocks.length; i++) {
          if (!allBlocks[i].dataset.eggBlockId) {
            allBlocks[i].dataset.eggBlockId = `b${i}`;
          }
        }
      }
      return block.dataset.eggBlockId || "root";
    }

    function collectCandidateGroups() {
      const colRect = readingCol.getBoundingClientRect();
      if (colRect.width <= 0 || colRect.height <= 0) return [];

      const obstacles = collectObstacleRects();
      const styleCache = new WeakMap();
      const groupsMap = new Map();

      const walker = document.createTreeWalker(readingCol, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const text = node.nodeValue;
        if (!text || !/[A-Za-z0-9]/.test(text)) continue;

        const parent = node.parentElement;
        if (!parent || parent.closest(EXCLUDED_SELECTOR)) continue;
        if (!isElementVisible(parent)) continue;

        let style = styleCache.get(parent);
        if (!style) {
          style = window.getComputedStyle(parent);
          styleCache.set(parent, style);
        }
        const fontSize = parseFloat(style.fontSize) || 14;
        const scale = getScaleForFontSize(fontSize);
        const blockId = getBlockId(parent);

        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (!/[A-Za-z0-9]/.test(ch)) continue;

          sharedRange.setStart(node, i);
          sharedRange.setEnd(node, i + 1);
          const charRect = sharedRange.getBoundingClientRect();
          if (charRect.width <= 0 || charRect.height <= 0) continue;

          const glyphTop = charRect.top + getGlyphTopOffset(style, ch, charRect.height);
          const cx = charRect.left + charRect.width * 0.5;

          if (!hasClearance(cx, glyphTop, scale, colRect, obstacles)) continue;

          let list = groupsMap.get(blockId);
          if (!list) {
            list = [];
            groupsMap.set(blockId, list);
          }
          list.push({
            node,
            index: i,
            blockId,
            word: extractWordAround(text, i),
            inViewport: glyphTop >= 30 && glyphTop <= window.innerHeight - 20,
          });
        }
      }

      return [...groupsMap.entries()].map(([blockId, items]) => ({ blockId, items }));
    }

    function applyPerch(perch) {
      if (!perch || !perch.node || !perch.node.isConnected) return false;
      const text = perch.node.nodeValue || "";
      if (perch.index >= text.length) return false;

      const parent = perch.node.parentElement;
      if (!parent || !isElementVisible(parent)) return false;

      const colRect = readingCol.getBoundingClientRect();
      sharedRange.setStart(perch.node, perch.index);
      sharedRange.setEnd(perch.node, perch.index + 1);
      const charRect = sharedRange.getBoundingClientRect();
      if (charRect.width <= 0 || charRect.height <= 0) return false;

      const style = window.getComputedStyle(parent);
      const fontSize = parseFloat(style.fontSize) || 14;
      const scale = getScaleForFontSize(fontSize);
      const ch = text[perch.index];
      const glyphTop = charRect.top + getGlyphTopOffset(style, ch, charRect.height);

      const left = charRect.left - colRect.left + charRect.width * 0.5 - EGG_BTN_W * 0.5;
      const top = glyphTop - colRect.top - EGG_CONTACT_Y;

      eggBtn.style.left = `${left.toFixed(1)}px`;
      eggBtn.style.top = `${top.toFixed(1)}px`;
      eggBtn.style.setProperty("--egg-scale", String(scale));
      eggBtn.style.setProperty("--egg-tilt", `${perch.tilt}deg`);

      const labelWord = perch.word ? ` on "${perch.word}"` : "";
      eggBtn.setAttribute("aria-label", `A small egg perched${labelWord} — click to tap it`);
      return true;
    }

    function pickRandomPerch({ avoidBlockId = "", preferViewport = false } = {}) {
      const groups = collectCandidateGroups();
      if (!groups.length) return false;

      let pool = groups;
      if (preferViewport) {
        const visibleGroups = groups
          .map((g) => ({
            blockId: g.blockId,
            items: g.items.filter((item) => item.inViewport),
          }))
          .filter((g) => g.items.length > 0);
        if (visibleGroups.length) pool = visibleGroups;
      }

      if (avoidBlockId && pool.length > 1) {
        const other = pool.filter((g) => g.blockId !== avoidBlockId);
        if (other.length) pool = other;
      }

      const chosenGroup = pool[Math.floor(Math.random() * pool.length)];
      const chosenItem = chosenGroup.items[Math.floor(Math.random() * chosenGroup.items.length)];
      // Subtle natural lean left or right
      const tilt = Math.random() < 0.7 ? -(5 + Math.floor(Math.random() * 5)) : 4 + Math.floor(Math.random() * 4);

      currentPerch = {
        node: chosenItem.node,
        index: chosenItem.index,
        blockId: chosenItem.blockId,
        word: chosenItem.word,
        tilt,
      };

      saveLastBlockId(currentPerch.blockId);
      return applyPerch(currentPerch);
    }

    function repositionCurrentPerch() {
      if (!currentPerch) {
        pickRandomPerch({ avoidBlockId: getLastBlockId() });
        return;
      }
      // Verify the current perch still has clearance after font load / resize;
      // otherwise pick a clean new perch.
      if (!currentPerch.node.isConnected) {
        pickRandomPerch({ avoidBlockId: currentPerch.blockId });
        return;
      }
      const parent = currentPerch.node.parentElement;
      if (!parent || !isElementVisible(parent)) {
        pickRandomPerch({ avoidBlockId: currentPerch.blockId });
        return;
      }

      const colRect = readingCol.getBoundingClientRect();
      sharedRange.setStart(currentPerch.node, currentPerch.index);
      sharedRange.setEnd(currentPerch.node, currentPerch.index + 1);
      const charRect = sharedRange.getBoundingClientRect();
      const style = window.getComputedStyle(parent);
      const fontSize = parseFloat(style.fontSize) || 14;
      const scale = getScaleForFontSize(fontSize);
      const ch = (currentPerch.node.nodeValue || "")[currentPerch.index] || "A";
      const glyphTop = charRect.top + getGlyphTopOffset(style, ch, charRect.height);
      const cx = charRect.left + charRect.width * 0.5;
      const obstacles = collectObstacleRects();

      if (hasClearance(cx, glyphTop, scale, colRect, obstacles)) {
        applyPerch(currentPerch);
      } else {
        pickRandomPerch({ avoidBlockId: currentPerch.blockId });
      }
    }

    function scheduleReposition() {
      if (resizeRaf) window.cancelAnimationFrame(resizeRaf);
      resizeRaf = window.requestAnimationFrame(() => {
        resizeRaf = 0;
        repositionCurrentPerch();
      });
    }

    // Place immediately on initial home-page load
    pickRandomPerch({ avoidBlockId: getLastBlockId() });

    // Re-align once webfonts finish loading and on viewport/layout changes
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(scheduleReposition);
    }
    window.addEventListener("resize", scheduleReposition, { passive: true });
    if (typeof ResizeObserver === "function") {
      const ro = new ResizeObserver(scheduleReposition);
      ro.observe(readingCol);
    }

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

    function announceToast(origin, topY, text) {
      spawnWhisper(origin.x, topY, text);
      if (toastEl) {
        toastEl.textContent = text;
      }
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
        spawnFlecks(origin.x, origin.y, 3, 15);
        if (window.PB_STAGE?.pulse) {
          window.PB_STAGE.pulse(origin.x, origin.y, 56, -2.2);
        }
        return;
      }

      if (clicks === 2) {
        eggBtn.dataset.stage = "2";
        eggBtn.title = "one more...";
        triggerAnim("is-tap-2");
        spawnFlecks(origin.x, origin.y, 4, 20);
        if (window.PB_STAGE?.pulse) {
          window.PB_STAGE.pulse(origin.x, origin.y, 76, -3.6);
        }
        return;
      }

      // 3rd click: hatch & trigger a randomized background easter-egg action
      hatching = true;
      eggBtn.dataset.stage = "3";
      eggBtn.title = "";
      spawnFlecks(origin.x, origin.y, 9, 30);

      const result = window.PB_STAGE?.triggerEasterEgg
        ? window.PB_STAGE.triggerEasterEgg(null, origin)
        : null;
      const disc = recordDiscovery("name-egg", origin);

      if (result && result.label) {
        const suffix = disc.justCompletedAll
          ? ` · ✦ ${TOTAL_EGGS}/${TOTAL_EGGS} found`
          : ` · ${disc.count}/${TOTAL_EGGS}`;
        announceToast(origin, rect.top, `↗ ${result.label}${suffix}`);
      }

      window.clearTimeout(respawnTimer);
      respawnTimer = window.setTimeout(() => {
        clicks = 0;
        hatching = false;
        pickRandomPerch({
          avoidBlockId: currentPerch ? currentPerch.blockId : "",
          preferViewport: true,
        });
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
