(() => {
  const canvas = document.getElementById("ambient-stage");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const motionBtn = document.getElementById("motion-toggle");
  const showSculptures = canvas.dataset.sculptures === "true";
  const rawScenes = showSculptures ? window.PB_SCENES : null;

  const MOTION_KEY = "pb-motion-paused";
  const reducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let paused = reducedMotion;
  try {
    const saved = localStorage.getItem(MOTION_KEY);
    if (saved === "1") paused = true;
    if (saved === "0") paused = false;
  } catch {}

  function getThemeName() {
    const t = document.documentElement.getAttribute("data-theme");
    return t === "dark" || t === "liverpool" || t === "barca" ? t : "light";
  }

  function getThemePalette() {
    const t = getThemeName();
    if (t === "liverpool") {
      return {
        key: t,
        dark: true,
        shadowRGB: "14, 3, 5",
        litRGB: "240, 196, 77",
        baseGrid: "rgba(218, 86, 104, 0.088)",
        lineHRGB: "232, 68, 92",
        lineVRGB: "240, 196, 77",
        glyphRGB: "236,178,180",
        tileRGB: "204,78,96",
        ringRGB: "240,196,77",
      };
    }
    if (t === "barca") {
      return {
        key: t,
        dark: true,
        shadowRGB: "5, 8, 22",
        litRGB: "237, 192, 44",
        baseGrid: "rgba(78, 132, 232, 0.095)",
        lineHRGB: "76, 146, 255",
        lineVRGB: "224, 58, 112",
        glyphRGB: "154,188,248",
        tileRGB: "168,52,102",
        ringRGB: "237,192,44",
      };
    }
    if (t === "dark") {
      return {
        key: t,
        dark: true,
        shadowRGB: "4, 10, 20",
        litRGB: "142, 188, 236",
        baseGrid: "rgba(130, 162, 198, 0.08)",
        lineHRGB: "134, 182, 232",
        lineVRGB: "134, 182, 232",
        glyphRGB: "156,190,226",
        tileRGB: "120,158,198",
        ringRGB: "138,176,216",
      };
    }
    return {
      key: "light",
      dark: false,
      shadowRGB: "52, 74, 99",
      litRGB: "116, 152, 192",
      baseGrid: "rgba(106, 125, 148, 0.068)",
      lineHRGB: "68, 98, 132",
      lineVRGB: "68, 98, 132",
      glyphRGB: "56,77,104",
      tileRGB: "106,125,148",
      ringRGB: "100,127,157",
    };
  }

  function syncMotionBtn() {
    if (!motionBtn) return;
    motionBtn.textContent = paused ? "resume motion" : "pause motion";
    motionBtn.setAttribute("aria-pressed", String(paused));
  }

  // ==========================================================================
  // 2D Spring-Wave Lattice for 3D Graph-Plane Divot & Ripples
  // ==========================================================================
  const CELL = 18;
  const WELL_RADIUS = 104;
  const WELL_SIGMA_SQ = 30 * 30;
  const WELL_DEPTH = 13;

  let viewW = 0;
  let viewH = 0;
  let anchorX = 0;
  let anchorY = 0;
  let readCenter = 0;
  let cols = 0;
  let rows = 0;
  let offsetXGrid = 0;
  let offsetYGrid = 0;

  let height = new Float32Array(0);
  let velocity = new Float32Array(0);
  let nextHeight = new Float32Array(0);
  let projX = new Float32Array(0);
  let projY = new Float32Array(0);

  // Smoothed pointer state
  const pointer = {
    active: false,
    x: -9999,
    y: -9999,
    smoothX: -9999,
    smoothY: -9999,
    prevX: -9999,
    prevY: -9999,
    vx: 0,
    vy: 0,
    strength: 0,
  };

  function allocateGrid() {
    cols = Math.ceil(viewW / CELL) + 3;
    rows = Math.ceil(viewH / CELL) + 3;
    offsetXGrid = -CELL;
    offsetYGrid = -CELL;
    const count = cols * rows;
    height = new Float32Array(count);
    velocity = new Float32Array(count);
    nextHeight = new Float32Array(count);
    projX = new Float32Array(count);
    projY = new Float32Array(count);
  }

  function injectPulse(px, py, radius, impulse) {
    if (!cols || !rows) return;
    const cMin = Math.max(1, Math.floor((px - radius - offsetXGrid) / CELL));
    const cMax = Math.min(cols - 2, Math.ceil((px + radius - offsetXGrid) / CELL));
    const rMin = Math.max(1, Math.floor((py - radius - offsetYGrid) / CELL));
    const rMax = Math.min(rows - 2, Math.ceil((py + radius - offsetYGrid) / CELL));
    const sigmaSq = (radius * 0.42) ** 2;

    for (let r = rMin; r <= rMax; r++) {
      const gy = offsetYGrid + r * CELL;
      const dy = gy - py;
      for (let c = cMin; c <= cMax; c++) {
        const gx = offsetXGrid + c * CELL;
        const dx = gx - px;
        const d2 = dx * dx + dy * dy;
        if (d2 > radius * radius) continue;
        const w = Math.exp(-d2 / (2 * sigmaSq));
        const idx = r * cols + c;
        velocity[idx] = Math.max(-12, Math.min(12, velocity[idx] + impulse * w));
      }
    }
  }

  function stepPhysics(dt) {
    if (!cols || !rows) return;
    const totalStep = Math.min(dt, 0.032) * 60;

    const targetStrength = pointer.active ? 1 : 0;
    pointer.strength += (targetStrength - pointer.strength) * Math.min(1, 0.16 * totalStep);
    if (pointer.active) {
      if (pointer.smoothX < -5000) {
        pointer.smoothX = pointer.x;
        pointer.smoothY = pointer.y;
        pointer.prevX = pointer.x;
        pointer.prevY = pointer.y;
        pointer.vx = 0;
        pointer.vy = 0;
      } else {
        pointer.smoothX += (pointer.x - pointer.smoothX) * Math.min(1, 0.34 * totalStep);
        pointer.smoothY += (pointer.y - pointer.smoothY) * Math.min(1, 0.34 * totalStep);
      }

      const vx = pointer.smoothX - pointer.prevX;
      const vy = pointer.smoothY - pointer.prevY;
      pointer.vx = vx / Math.max(dt, 0.008);
      pointer.vy = vy / Math.max(dt, 0.008);

      const speed = Math.hypot(vx, vy);
      if (speed > 1.4) {
        const clamped = Math.min(speed, 18);
        injectPulse(pointer.smoothX, pointer.smoothY, 48, -clamped * 0.075);
      }
      pointer.prevX = pointer.smoothX;
      pointer.prevY = pointer.smoothY;
    } else {
      pointer.vx *= 0.85;
      pointer.vy *= 0.85;
    }

    // Sub-step so the 2D discrete wave equation stays strictly CFL-stable at any FPS / frame drop
    const subSteps = Math.max(1, Math.ceil(totalStep / 0.75));
    const subStep = totalStep / subSteps;
    const waveK = 0.13;
    const springK = 0.056;
    const damping = Math.pow(0.885, subStep);
    const hasWell = pointer.strength > 0.005 && pointer.smoothX > -4000;
    const rLimitSq = WELL_RADIUS * WELL_RADIUS;

    for (let s = 0; s < subSteps; s++) {
      for (let r = 1; r < rows - 1; r++) {
        const rowOff = r * cols;
        const gy = offsetYGrid + r * CELL;
        const dy = gy - pointer.smoothY;
        const dy2 = dy * dy;

        for (let c = 1; c < cols - 1; c++) {
          const idx = rowOff + c;
          const h = height[idx];
          const lap =
            height[idx - 1] +
            height[idx + 1] +
            height[idx - cols] +
            height[idx + cols] -
            4 * h;

          let target = 0;
          let pull = springK;
          if (hasWell && dy2 < rLimitSq) {
            const gx = offsetXGrid + c * CELL;
            const dx = gx - pointer.smoothX;
            const d2 = dx * dx + dy2;
            if (d2 < rLimitSq) {
              const g = Math.exp(-d2 / (2 * WELL_SIGMA_SQ));
              target = -WELL_DEPTH * pointer.strength * g;
              pull = springK + 0.11 * g * pointer.strength;
            }
          }

          const accel = lap * waveK + (target - h) * pull;
          const v = Math.max(-12, Math.min(12, (velocity[idx] + accel * subStep) * damping));
          velocity[idx] = v;
          nextHeight[idx] = Math.max(-18, Math.min(14, h + v * subStep));
        }
      }

      const swap = height;
      height = nextHeight;
      nextHeight = swap;
    }
  }

  function sampleDisplacement(x, y) {
    if (!cols || !rows) return 0;
    const fc = (x - offsetXGrid) / CELL;
    const fr = (y - offsetYGrid) / CELL;
    const c = Math.max(0, Math.min(cols - 1, Math.round(fc)));
    const r = Math.max(0, Math.min(rows - 1, Math.round(fr)));
    return height[r * cols + c] || 0;
  }

  function drawDeformedGrid() {
    if (!cols || !rows) return;
    const pal = getThemePalette();
    const dark = pal.dark;

    const focalX = pointer.smoothX > -4000 ? pointer.smoothX : viewW * 0.5;
    const focalY = pointer.smoothY > -4000 ? pointer.smoothY : viewH * 0.5;

    for (let r = 0; r < rows; r++) {
      const gy = offsetYGrid + r * CELL;
      const rowOff = r * cols;
      for (let c = 0; c < cols; c++) {
        const idx = rowOff + c;
        const gx = offsetXGrid + c * CELL;
        const z = height[idx];
        if (Math.abs(z) < 0.02) {
          projX[idx] = gx;
          projY[idx] = gy;
        } else {
          const persp = 1 / (1 - z * 0.0038);
          projX[idx] = focalX + (gx - focalX) * persp;
          projY[idx] = focalY + (gy - focalY) * persp - z * 0.44;
        }
      }
    }

    // 1. Directional 3D surface shading on deformed facets
    for (let r = 1; r < rows - 2; r++) {
      const rowOff = r * cols;
      for (let c = 1; c < cols - 2; c++) {
        const i00 = rowOff + c;
        const i10 = i00 + 1;
        const i01 = i00 + cols;
        const i11 = i01 + 1;

        const z00 = height[i00];
        const z10 = height[i10];
        const z01 = height[i01];
        const z11 = height[i11];
        const avgZ = (z00 + z10 + z01 + z11) * 0.25;
        const dzdx = (z10 - z00 + (z11 - z01)) * 0.5;
        const dzdy = (z01 - z00 + (z11 - z10)) * 0.5;
        const energy = Math.abs(avgZ) * 0.04 + Math.hypot(dzdx, dzdy) * 0.12;
        if (energy < 0.055) continue;

        const invLen = 1 / Math.hypot(-dzdx, -dzdy, 10.5);
        const nx = -dzdx * invLen;
        const ny = -dzdy * invLen;
        const shade = nx * -0.62 + ny * -0.72;

        const depthAlpha = Math.min(dark ? 0.11 : 0.065, energy * (dark ? 0.085 : 0.05));
        if (shade < -0.02) {
          const a = Math.min(dark ? 0.14 : 0.07, depthAlpha + Math.abs(shade) * (dark ? 0.10 : 0.055));
          ctx.fillStyle = `rgba(${pal.shadowRGB}, ${a.toFixed(3)})`;
        } else {
          const a = Math.min(dark ? 0.09 : 0.055, shade * (dark ? 0.11 : 0.065) + depthAlpha * 0.3);
          ctx.fillStyle = `rgba(${pal.litRGB}, ${a.toFixed(3)})`;
        }

        ctx.beginPath();
        ctx.moveTo(projX[i00], projY[i00]);
        ctx.lineTo(projX[i10], projY[i10]);
        ctx.lineTo(projX[i11], projY[i11]);
        ctx.lineTo(projX[i01], projY[i01]);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 2. Quiet undisturbed base grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = pal.baseGrid;
    ctx.beginPath();
    for (let r = 0; r < rows; r++) {
      const rowOff = r * cols;
      for (let c = 0; c < cols - 1; c++) {
        const a = rowOff + c;
        const b = a + 1;
        if (Math.abs(height[a]) + Math.abs(height[b]) < 0.35) {
          ctx.moveTo(projX[a], projY[a]);
          ctx.lineTo(projX[b], projY[b]);
        }
      }
    }
    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows - 1; r++) {
        const a = r * cols + c;
        const b = a + cols;
        if (Math.abs(height[a]) + Math.abs(height[b]) < 0.35) {
          ctx.moveTo(projX[a], projY[a]);
          ctx.lineTo(projX[b], projY[b]);
        }
      }
    }
    ctx.stroke();

    // 3. Highlighted displaced grid segments
    for (let r = 0; r < rows; r++) {
      const rowOff = r * cols;
      for (let c = 0; c < cols - 1; c++) {
        const a = rowOff + c;
        const b = a + 1;
        const mag = Math.abs(height[a]) + Math.abs(height[b]);
        if (mag < 0.35) continue;
        const slope = Math.abs(height[b] - height[a]);
        const alpha = Math.min(dark ? 0.28 : 0.21, (dark ? 0.085 : 0.07) + mag * 0.0065 + slope * 0.018);
        ctx.strokeStyle = `rgba(${pal.lineHRGB}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(projX[a], projY[a]);
        ctx.lineTo(projX[b], projY[b]);
        ctx.stroke();
      }
    }

    for (let c = 0; c < cols; c++) {
      for (let r = 0; r < rows - 1; r++) {
        const a = r * cols + c;
        const b = a + cols;
        const mag = Math.abs(height[a]) + Math.abs(height[b]);
        if (mag < 0.35) continue;
        const slope = Math.abs(height[b] - height[a]);
        const alpha = Math.min(dark ? 0.28 : 0.21, (dark ? 0.085 : 0.07) + mag * 0.0065 + slope * 0.018);
        ctx.strokeStyle = `rgba(${pal.lineVRGB}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(projX[a], projY[a]);
        ctx.lineTo(projX[b], projY[b]);
        ctx.stroke();
      }
    }
  }

  // ==========================================================================
  // Floating ASCII Figures (Strictly Max 2 On-Screen) & Modular Easter Egg Engine
  // ==========================================================================
  const MAX_BODIES = 2;
  const EASTER_MODES = ["chaos", "hyper", "explode", "cursor"];
  const MODE_LABELS = {
    chaos: "chaos physics",
    hyper: "hyper morph",
    explode: "ascii shatter",
    cursor: "cursor vortex",
  };
  const MODE_DURATIONS = {
    hyper: 4.0,
    chaos: 6.5,
    explode: 7.0,
    cursor: 7.5,
  };
  const MODE_DURATION = 7.0;

  // Preprocess all scenes (3D-shaded sculptures + curated Mozz line-art + club stadiums/crests)
  const scenePool = [];
  const defaultIndices = [];
  const clubIndices = { liverpool: [], barca: [] };

  function pushSceneItem(s, group) {
    if (!s || !Array.isArray(s.rows)) return;
    const rowCount = s.rows.length;
    let colCount = 0;
    let minX = Infinity;
    let maxX = -1;
    let minY = Infinity;
    let maxY = -1;
    const glyphs = [];

    for (let y = 0; y < rowCount; y++) {
      const row = s.rows[y] || "";
      if (row.length > colCount) colCount = row.length;
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch && ch !== " ") {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
          glyphs.push({ x, y, ch });
        }
      }
    }
    if (!glyphs.length) return;

    const isLine = s.style === "line";
    const lineRatio = isLine ? 1.65 : 1.5;
    const centerX = (minX + maxX + 1) * 0.5;
    const centerY = (minY + maxY + 1) * 0.5;
    const spanW = maxX - minX + 1;
    const spanH = (maxY - minY + 1) * lineRatio;

    const targetFootprint = group === "default" ? 295 : 325;
    const baseCell = isLine
      ? Math.max(4.2, Math.min(6.4, targetFootprint / Math.max(spanW, spanH)))
      : 3.6;

    const idx = scenePool.length;
    scenePool.push({
      name: s.name || "Figure",
      style: isLine ? "line" : "shaded",
      artist: s.artist || null,
      group,
      rows: s.rows,
      rowCount,
      colCount,
      glyphs,
      minX,
      maxX,
      minY,
      maxY,
      centerX,
      centerY,
      spanW,
      spanH,
      lineRatio,
      baseCell,
      alphaBoost: isLine ? 1.28 : 1.0,
      pixelRadius: Math.max(spanW * baseCell, spanH * baseCell) * 0.44,
    });

    if (group === "liverpool" || group === "barca") {
      clubIndices[group].push(idx);
    } else {
      defaultIndices.push(idx);
    }
  }

  if (rawScenes) {
    for (const s of [...(rawScenes.left || []), ...(rawScenes.right || []), ...(rawScenes.mozz || [])]) {
      pushSceneItem(s, "default");
    }
    if (rawScenes.clubs) {
      for (const s of rawScenes.clubs.liverpool || []) pushSceneItem(s, "liverpool");
      for (const s of rawScenes.clubs.barca || []) pushSceneItem(s, "barca");
    }
  }

  function getSceneGroupForTheme(t) {
    if (t === "liverpool" && clubIndices.liverpool.length >= 2) return "liverpool";
    if (t === "barca" && clubIndices.barca.length >= 2) return "barca";
    return "default";
  }

  function getGroupIndices(group) {
    if (group === "liverpool" && clubIndices.liverpool.length >= 2) return clubIndices.liverpool;
    if (group === "barca" && clubIndices.barca.length >= 2) return clubIndices.barca;
    return defaultIndices;
  }

  let activeSceneGroup = getSceneGroupForTheme(getThemeName());

  let spriteTheme = null;
  let spriteCache = new Map();

  function invalidateSprites() {
    spriteTheme = null;
    spriteCache.clear();
  }

  function getSprite(sceneIdx) {
    const pal = getThemePalette();
    const themeKey = pal.key;
    if (spriteTheme !== themeKey) {
      spriteTheme = themeKey;
      spriteCache.clear();
    }
    if (spriteCache.has(sceneIdx)) return spriteCache.get(sceneIdx);

    const scene = scenePool[sceneIdx];
    if (!scene) return null;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cell = scene.baseCell;
    const rowH = cell * scene.lineRatio;
    const pad = 8;
    const w = Math.ceil(scene.colCount * cell + pad * 2);
    const h = Math.ceil(scene.rowCount * rowH + pad * 2);

    const off = document.createElement("canvas");
    off.width = Math.max(1, Math.ceil(w * dpr));
    off.height = Math.max(1, Math.ceil(h * dpr));
    const octx = off.getContext("2d");
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    octx.textBaseline = "top";

    const glyphRGB = pal.glyphRGB;
    const tileRGB = pal.tileRGB;

    if (scene.style === "line") {
      octx.font = `${(cell * 1.66).toFixed(2)}px Menlo, "JetBrains Mono", monospace`;
      octx.fillStyle = `rgba(${glyphRGB}, 1)`;
      for (let i = 0; i < scene.glyphs.length; i++) {
        const g = scene.glyphs[i];
        octx.fillText(g.ch, pad + g.x * cell, pad + g.y * rowH);
      }
    } else {
      octx.font = `${(cell * 1.6).toFixed(2)}px monospace`;
      octx.fillStyle = `rgba(${tileRGB}, 0.13)`;
      for (let i = 0; i < scene.glyphs.length; i++) {
        const g = scene.glyphs[i];
        octx.fillRect(pad + g.x * cell, pad + g.y * rowH, cell, rowH);
      }
      octx.fillStyle = `rgba(${glyphRGB}, 1)`;
      for (let i = 0; i < scene.glyphs.length; i++) {
        const g = scene.glyphs[i];
        octx.fillText(g.ch, pad + g.x * cell, pad + g.y * rowH);
      }
    }

    const entry = {
      canvas: off,
      width: w,
      height: h,
      pad,
      anchorX: pad + scene.centerX * cell,
      anchorY: pad + scene.centerY * rowH,
    };
    spriteCache.set(sceneIdx, entry);
    return entry;
  }

  function shuffle(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = out[i];
      out[i] = out[j];
      out[j] = tmp;
    }
    return out;
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  // Strictly max 2 floating figure bodies
  let bodies = [];
  let nextBodyId = 1;

  const eggState = {
    mode: null, // "chaos" | "hyper" | "explode" | "cursor" | null
    lastMode: null,
    timer: 0,
    duration: MODE_DURATION,
    repelTimer: 0,
    particles: [],
    reassembled: false,
    rippleCooldown: 0,
  };

  const popFx = {
    outgoing: [], // { x, y, rot, scale, startScale, alpha, sizeScale, sceneIdx, timer, popped }
    pending: [], // { delay, body }
    sparks: [], // { x, y, vx, vy, rot, vRot, ch, size, alpha, life, maxLife }
    rings: [], // { x, y, r, maxR, life, maxLife, inward }
  };

  function makeRotationOrder(startIdx) {
    const pool = getGroupIndices(activeSceneGroup);
    if (activeSceneGroup !== "default") return [startIdx];
    const rest = pool.filter((i) => i !== startIdx);
    return [startIdx, ...shuffle(rest)];
  }

  function getActiveScenePair(body) {
    const len = body.order.length;
    if (len <= 1) {
      const idx0 = body.order[0];
      body.sceneCursor = 0;
      return {
        currentIdx: idx0,
        nextIdx: idx0,
        current: scenePool[idx0],
        next: scenePool[idx0],
        morph: 0,
      };
    }
    const period = eggState.mode === "hyper" ? 1.85 : body.period;
    const idx = Math.floor(body.morphClock / period) % len;
    const nextIdx = (idx + 1) % len;
    body.sceneCursor = idx;
    const localT = body.morphClock % period;
    const morphWindow = eggState.mode === "hyper" ? 0.75 : Math.min(2.4, period * 0.22);
    const morph = Math.max(0, Math.min(1, (localT - (period - morphWindow)) / morphWindow));
    return {
      currentIdx: body.order[idx],
      nextIdx: body.order[nextIdx],
      current: scenePool[body.order[idx]],
      next: scenePool[body.order[nextIdx]],
      morph,
    };
  }

  function viewportScale() {
    return Math.max(0.62, Math.min(1, viewW / 680));
  }

  function bodyRadius(body) {
    const scene = scenePool[body.order[body.sceneCursor % body.order.length]];
    return (scene ? scene.pixelRadius : 115) * body.sizeScale * body.scale * viewportScale();
  }

  function pickRandomPoint(radius, existingBodies) {
    const padX = Math.min(viewW * 0.36, Math.max(54, radius * 0.72));
    const padY = Math.min(viewH * 0.36, Math.max(54, radius * 0.72));
    const minDist = Math.min(viewW, viewH) * 0.38;

    let bestX = randRange(padX, Math.max(padX + 1, viewW - padX));
    let bestY = randRange(padY, Math.max(padY + 1, viewH - padY));
    let bestScore = -1;

    for (let attempt = 0; attempt < 20; attempt++) {
      const x = randRange(padX, Math.max(padX + 1, viewW - padX));
      const y = randRange(padY, Math.max(padY + 1, viewH - padY));
      let nearest = Infinity;
      for (const other of existingBodies) {
        const d = Math.hypot(x - other.x, y - other.y);
        if (d < nearest) nearest = d;
      }
      if (nearest >= minDist) return { x, y };
      if (nearest > bestScore) {
        bestScore = nearest;
        bestX = x;
        bestY = y;
      }
    }
    return { x: bestX, y: bestY };
  }

  function createBody(opts = {}) {
    const startIdx =
      typeof opts.sceneIdx === "number"
        ? opts.sceneIdx % scenePool.length
        : Math.floor(Math.random() * scenePool.length);
    const sizeScale = opts.sizeScale ?? randRange(0.88, 1.04);
    const scene = scenePool[startIdx];
    const approxR = (scene ? scene.pixelRadius : 115) * sizeScale;
    const pos =
      typeof opts.x === "number" && typeof opts.y === "number"
        ? { x: opts.x, y: opts.y }
        : pickRandomPoint(approxR, bodies);

    const angle = randRange(0, Math.PI * 2);
    const speed = opts.speed ?? randRange(13, 22);

    return {
      id: nextBodyId++,
      x: pos.x,
      y: pos.y,
      vx: opts.vx ?? Math.cos(angle) * speed,
      vy: opts.vy ?? Math.sin(angle) * speed,
      rot: opts.rot ?? 0,
      vRot: opts.vRot ?? 0,
      sizeScale,
      alpha: opts.alpha ?? randRange(0.44, 0.56),
      scale: opts.scale ?? 1,
      vScale: opts.vScale ?? 0,
      targetScale: opts.targetScale ?? 1,
      order: Array.isArray(opts.order) && opts.order.length ? opts.order : makeRotationOrder(startIdx),
      sceneCursor: 0,
      morphClock: opts.morphClock ?? randRange(0, 9),
      period: opts.period ?? randRange(11.5, 14.5),
      bobPhase: randRange(0, Math.PI * 2),
      bobFreq: randRange(0.42, 0.7),
      bobAmp: randRange(5, 10),
      orbitAngle: randRange(0, Math.PI * 2),
      orbitRadius: randRange(82, 132),
      orbitSpeed: (Math.random() < 0.5 ? -1 : 1) * randRange(1.8, 2.5),
      trail: [],
    };
  }

  function buildBodiesForGroup(group, animateIn) {
    const out = [];
    const pool = getGroupIndices(group);
    if (!pool.length) return out;

    if (group === "liverpool" || group === "barca") {
      // Strictly 2 club figures: Stadium + Crest positioned cleanly on opposite margins
      const leftMarginX = Math.max(115, Math.min(viewW * 0.2, anchorX - 110));
      const rightMarginX = Math.min(viewW - 115, Math.max(viewW * 0.8, anchorX + 760));
      const spots = [
        { x: leftMarginX, y: Math.max(150, Math.min(viewH - 150, viewH * 0.36)) },
        { x: rightMarginX, y: Math.max(150, Math.min(viewH - 150, viewH * 0.62)) },
      ];
      // Randomly flip which margin gets stadium vs crest on each pop-in for freshness
      if (Math.random() < 0.5) spots.reverse();

      for (let i = 0; i < Math.min(MAX_BODIES, pool.length); i++) {
        const sceneIdx = pool[i];
        out.push(
          createBody({
            sceneIdx,
            order: [sceneIdx],
            x: spots[i].x,
            y: spots[i].y,
            sizeScale: i === 0 ? 1.02 : 0.94,
            alpha: i === 0 ? 0.6 : 0.56,
            scale: animateIn ? 0.04 : 1,
            vScale: animateIn ? 7.8 : 0,
            targetScale: 1,
            morphClock: 0,
          })
        );
      }
      return out;
    }

    const picks = shuffle(pool);
    const half = Math.max(1, Math.ceil(picks.length / MAX_BODIES));
    for (let i = 0; i < MAX_BODIES; i++) {
      const playlist = picks.slice(i * half, (i + 1) * half);
      const order = playlist.length ? playlist : picks;
      out.push(
        createBody({
          sceneIdx: order[0],
          order,
          sizeScale: i === 0 ? randRange(0.95, 1.05) : randRange(0.84, 0.94),
          alpha: i === 0 ? 0.55 : 0.44,
          scale: animateIn ? 0.04 : 1,
          vScale: animateIn ? 7.4 : 0,
          targetScale: 1,
          morphClock: i * 5.2,
        })
      );
    }
    return out;
  }

  function initSculptures() {
    if (!showSculptures || !scenePool.length) return;
    activeSceneGroup = getSceneGroupForTheme(getThemeName());
    bodies = buildBodiesForGroup(activeSceneGroup, false);
  }

  function spawnPopBurst(x, y, sceneIdx, scale, sizeScale, alpha) {
    const scene = scenePool[sceneIdx];
    const approxR = (scene ? scene.pixelRadius : 110) * sizeScale * Math.max(0.5, scale) * viewportScale();
    popFx.rings.push({
      x,
      y,
      r: approxR * 0.42,
      maxR: approxR * 1.48,
      life: 0,
      maxLife: 0.42,
    });
    injectPulse(x, y, 118, -7.2);

    if (!scene || !scene.glyphs.length) return;
    const glyphs = scene.glyphs;
    const count = Math.min(46, glyphs.length);
    const step = Math.max(1, Math.floor(glyphs.length / count));
    const cell = scene.baseCell * sizeScale * Math.max(0.6, scale) * viewportScale();
    const rowH = cell * scene.lineRatio;

    for (let i = 0; i < glyphs.length; i += step) {
      const g = glyphs[i];
      const lx = (g.x - scene.centerX) * cell;
      const ly = (g.y - scene.centerY) * rowH;
      const dist = Math.hypot(lx, ly) || 1;
      const spd = randRange(125, 310);
      popFx.sparks.push({
        ch: g.ch,
        x: x + lx * 0.65,
        y: y + ly * 0.65,
        vx: (lx / dist) * spd + randRange(-45, 45),
        vy: (ly / dist) * spd + randRange(-45, 45),
        rot: randRange(0, Math.PI * 2),
        vRot: randRange(-8, 8),
        size: Math.max(8, cell * 1.7),
        alpha: Math.min(0.95, alpha * 1.35),
        life: 0,
        maxLife: randRange(0.42, 0.64),
      });
    }
  }

  function transitionSceneGroup(nextGroup) {
    activeSceneGroup = nextGroup;
    popFx.pending = [];

    // Clear explode shatter if active so new group pops cleanly
    if (eggState.mode === "explode") {
      eggState.mode = null;
      eggState.particles = [];
      eggState.reassembled = false;
    }

    if (paused) {
      popFx.outgoing = [];
      popFx.sparks = [];
      popFx.rings = [];
      bodies = buildBodiesForGroup(nextGroup, false);
      renderFrame(elapsed);
      return;
    }

    // Pop out all current figures with a swell-then-burst animation
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      const { currentIdx } = getActiveScenePair(b);
      popFx.outgoing.push({
        x: b.x,
        y: b.y,
        rot: b.rot,
        scale: b.scale,
        startScale: Math.max(0.4, b.scale),
        alpha: b.alpha,
        sizeScale: b.sizeScale,
        sceneIdx: currentIdx,
        timer: -i * 0.06,
        popped: false,
      });
    }
    bodies = [];

    // Schedule the 2 new figures to pop up right after the old ones burst
    const incoming = buildBodiesForGroup(nextGroup, true);
    for (let i = 0; i < incoming.length; i++) {
      popFx.pending.push({
        delay: 0.2 + i * 0.13,
        body: incoming[i],
      });
    }
  }

  function clampBodyToViewport(body) {
    const r = Math.min(Math.min(viewW, viewH) * 0.35, bodyRadius(body) * 0.62);
    body.x = Math.max(r, Math.min(viewW - r, body.x));
    body.y = Math.max(r, Math.min(viewH - r, body.y));
  }

  // ==========================================================================
  // Easter Egg Activators (Always Respecting Max 2 Objects!)
  // ==========================================================================
  function spawnExplodeParticles(origin) {
    const ox = origin ? origin.x : viewW * 0.5;
    const oy = origin ? origin.y : viewH * 0.2;
    const particles = [];
    const maxTotal = 440;
    const perBodyCap = Math.max(120, Math.floor(maxTotal / Math.max(1, bodies.length)));

    for (const b of bodies) {
      const { current } = getActiveScenePair(b);
      if (!current) continue;
      const glyphs = current.glyphs;
      const step = Math.max(1, Math.floor(glyphs.length / perBodyCap));
      const cosR = Math.cos(b.rot);
      const sinR = Math.sin(b.rot);
      const cell = current.baseCell * b.sizeScale * b.scale * viewportScale();
      const rowH = cell * current.lineRatio;

      for (let i = 0; i < glyphs.length; i += step) {
        const g = glyphs[i];
        const lx = (g.x - current.centerX) * cell;
        const ly = (g.y - current.centerY) * rowH;
        const wx = b.x + lx * cosR - ly * sinR;
        const wy = b.y + lx * sinR + ly * cosR;

        const dxC = wx - b.x;
        const dyC = wy - b.y;
        const distC = Math.hypot(dxC, dyC) || 1;
        const dxO = wx - ox;
        const dyO = wy - oy;
        const distO = Math.hypot(dxO, dyO) || 1;

        const burstSpeed = randRange(95, 250);
        const eggKick = randRange(55, 135);

        particles.push({
          ch: g.ch,
          x: wx,
          y: wy,
          vx: (dxC / distC) * burstSpeed + (dxO / distO) * eggKick + randRange(-45, 45),
          vy: (dyC / distC) * burstSpeed + (dyO / distO) * eggKick + randRange(-60, 35),
          rot: randRange(0, Math.PI * 2),
          vRot: randRange(-4.8, 4.8),
          size: Math.max(8, cell * (current.style === "line" ? 1.7 : 2.1)),
          alpha: Math.min(0.88, b.alpha * current.alphaBoost * 1.15),
          bodyId: b.id,
          relX: lx,
          relY: ly,
        });
      }
    }

    // Add a handful of spark glyphs bursting from the egg
    for (let k = 0; k < 14; k++) {
      const ang = (k / 14) * Math.PI * 2 + randRange(-0.15, 0.15);
      const spd = randRange(105, 240);
      particles.push({
        ch: "01@#*%?:"[k % 8],
        x: ox,
        y: oy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        rot: randRange(0, Math.PI * 2),
        vRot: randRange(-5.5, 5.5),
        size: randRange(9, 12),
        alpha: 0.72,
        bodyId: null,
        relX: 0,
        relY: 0,
      });
    }

    // Pick fresh separated landing zones for the 2 bodies on reassembly
    const placed = [];
    for (const b of bodies) {
      const p = pickRandomPoint(bodyRadius(b), placed);
      b.x = p.x;
      b.y = p.y;
      b.rot = 0;
      b.vRot = 0;
      placed.push(b);
    }

    eggState.particles = particles;
    eggState.reassembled = false;
  }

  function startMode(mode, origin) {
    if (!showSculptures || !scenePool.length) return null;

    // Normalize legacy alias if external callers pass "swarm"
    const resolved = mode === "swarm" ? "hyper" : mode;

    // Enforce strict max 2 bodies
    if (bodies.length > MAX_BODIES) bodies.length = MAX_BODIES;
    for (const b of bodies) {
      b.targetScale = 1;
      b.scale = 1;
      b.trail.length = 0;
    }

    eggState.particles = [];
    eggState.reassembled = false;
    eggState.mode = resolved;
    eggState.lastMode = resolved;
    eggState.timer = 0;
    eggState.duration = MODE_DURATIONS[resolved] || MODE_DURATION;
    eggState.repelTimer = 0;
    eggState.rippleCooldown = 0;

    const ox = origin && Number.isFinite(origin.x) ? origin.x : viewW * 0.5;
    const oy = origin && Number.isFinite(origin.y) ? origin.y : viewH * 0.25;

    injectPulse(ox, oy, 110, -5.8);

    if (resolved === "chaos") {
      // Launch the 2 existing figures into gentle physics collisions & bounces
      for (const b of bodies) {
        const dx = b.x - ox;
        const dy = b.y - oy;
        const d = Math.hypot(dx, dy) || 1;
        b.vx = (dx / d) * randRange(200, 310) + randRange(-70, 70);
        b.vy = (dy / d) * randRange(130, 220) - randRange(110, 190);
        b.vRot = randRange(-2.4, 2.4);
      }
    } else if (resolved === "hyper") {
      // Smooth drifting morph showcase through the 24-figure gallery (still max 2!)
      for (const b of bodies) {
        const ang = randRange(0, Math.PI * 2);
        const spd = randRange(82, 120);
        b.vx = Math.cos(ang) * spd;
        b.vy = Math.sin(ang) * spd;
        b.morphClock = randRange(0, 2.65);
      }
    } else if (resolved === "explode") {
      spawnExplodeParticles({ x: ox, y: oy });
    } else if (resolved === "cursor") {
      // The 2 figures gently orbit opposite sides of the cursor
      bodies.forEach((b, idx) => {
        b.orbitAngle = idx * Math.PI + randRange(-0.2, 0.2);
        b.orbitRadius = idx === 0 ? 86 : 126;
        b.orbitSpeed = (idx === 0 ? 1 : -1) * randRange(1.25, 1.65);
      });
    }

    renderFrame(elapsed);
    return { mode: resolved, label: MODE_LABELS[resolved] || resolved };
  }

  function resetEasterEgg() {
    eggState.mode = null;
    eggState.timer = 0;
    eggState.particles = [];
    eggState.reassembled = false;
    for (const b of bodies) b.trail.length = 0;
  }

  function triggerEasterEgg(requestedMode, origin) {
    if (!showSculptures || !scenePool.length) return null;

    if (paused) {
      paused = false;
      try {
        localStorage.setItem(MOTION_KEY, "0");
      } catch {}
      syncMotionBtn();
      startLoop();
    }

    let chosen = requestedMode === "swarm" ? "hyper" : requestedMode;
    if (!chosen || !EASTER_MODES.includes(chosen)) {
      const candidates = EASTER_MODES.filter((m) => m !== eggState.lastMode);
      chosen = candidates[Math.floor(Math.random() * candidates.length)];
    }

    return startMode(chosen, origin);
  }

  // ==========================================================================
  // Step Floating Figures & Active Mode Physics
  // ==========================================================================
  function stepPopFx(dt) {
    // 1. Outgoing swell -> pop
    for (let i = popFx.outgoing.length - 1; i >= 0; i--) {
      const o = popFx.outgoing[i];
      o.timer += dt;
      if (o.timer < 0) continue;
      if (o.timer < 0.13) {
        const p = o.timer / 0.13;
        o.scale = o.startScale * (1 + 0.24 * Math.sin(p * Math.PI * 0.5));
      } else {
        if (!o.popped) {
          o.popped = true;
          spawnPopBurst(o.x, o.y, o.sceneIdx, o.scale, o.sizeScale, o.alpha);
        }
        const p = Math.min(1, (o.timer - 0.13) / 0.08);
        o.scale = o.startScale * 1.24 * (1 - p);
        o.alpha *= 0.72;
        if (p >= 1) {
          popFx.outgoing.splice(i, 1);
        }
      }
    }

    // 2. Staggered incoming pop-ups
    for (let i = popFx.pending.length - 1; i >= 0; i--) {
      const item = popFx.pending[i];
      item.delay -= dt;
      if (item.delay <= 0) {
        const nb = item.body;
        bodies.push(nb);
        popFx.rings.push({
          x: nb.x,
          y: nb.y,
          r: 18,
          maxR: Math.max(85, bodyRadius(nb) * 1.25),
          life: 0,
          maxLife: 0.45,
        });
        injectPulse(nb.x, nb.y, 110, -6.5);
        popFx.pending.splice(i, 1);
      }
    }

    // 3. Popping ASCII sparks
    const drag = Math.pow(0.92, dt * 60);
    for (let i = popFx.sparks.length - 1; i >= 0; i--) {
      const sp = popFx.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        popFx.sparks.splice(i, 1);
        continue;
      }
      sp.vx *= drag;
      sp.vy *= drag;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.rot += sp.vRot * dt;
    }

    // 4. Expanding pop rings
    for (let i = popFx.rings.length - 1; i >= 0; i--) {
      const rg = popFx.rings[i];
      rg.life += dt;
      if (rg.life >= rg.maxLife) {
        popFx.rings.splice(i, 1);
        continue;
      }
      const p = rg.life / rg.maxLife;
      const ease = 1 - (1 - p) * (1 - p);
      rg.r = 16 + (rg.maxR - 16) * ease;
    }
  }

  function stepSculptures(dt) {
    if (!showSculptures || !scenePool.length) return;
    stepPopFx(dt);
    if (!bodies.length) return;

    if (eggState.mode) {
      eggState.timer += dt;
      if (eggState.repelTimer > 0) eggState.repelTimer = Math.max(0, eggState.repelTimer - dt);
      if (eggState.rippleCooldown > 0) eggState.rippleCooldown = Math.max(0, eggState.rippleCooldown - dt);

      if (eggState.timer >= eggState.duration) {
        eggState.mode = null;
        eggState.particles = [];
        for (const b of bodies) b.trail.length = 0;
      }
    }

    // Mode: ASCII Shatter & Reassemble
    if (eggState.mode === "explode") {
      const reassembleStart = eggState.duration - 2.2;
      const isReassembling = eggState.timer >= reassembleStart;
      const bodyMap = new Map();
      for (const b of bodies) bodyMap.set(b.id, b);

      const px = pointer.active ? pointer.smoothX : -9999;
      const py = pointer.active ? pointer.smoothY : -9999;
      const pullProgress = isReassembling
        ? Math.min(1, (eggState.timer - reassembleStart) / 1.9)
        : 0;

      for (let i = 0; i < eggState.particles.length; i++) {
        const p = eggState.particles[i];
        if (isReassembling && p.bodyId && bodyMap.has(p.bodyId)) {
          const targetBody = bodyMap.get(p.bodyId);
          const tx = targetBody.x + p.relX;
          const ty = targetBody.y + p.relY;
          const k = 4.8 + pullProgress * 16;
          p.vx += (tx - p.x) * k * dt;
          p.vy += (ty - p.y) * k * dt;
          const damp = Math.pow(0.84, dt * 60);
          p.vx *= damp;
          p.vy *= damp;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot *= Math.pow(0.86, dt * 60);
        } else {
          const drag = Math.pow(0.984, dt * 60);
          p.vx = (p.vx + Math.sin(elapsed * 1.1 + i * 0.37) * 18 * dt) * drag;
          p.vy = (p.vy + Math.cos(elapsed * 0.95 + i * 0.51) * 16 * dt + 12 * dt) * drag;

          if (px > -4000) {
            const dx = p.x - px;
            const dy = p.y - py;
            const d2 = dx * dx + dy * dy;
            if (d2 < 110 * 110 && d2 > 1) {
              const d = Math.sqrt(d2);
              const force = (1 - d / 110) * 380 * dt;
              p.vx += (dx / d) * force + pointer.vx * 0.05 * dt;
              p.vy += (dy / d) * force + pointer.vy * 0.05 * dt;
            }
          }

          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.rot += p.vRot * dt;

          if (p.x < 8) { p.x = 8; p.vx = Math.abs(p.vx) * 0.72; }
          else if (p.x > viewW - 8) { p.x = viewW - 8; p.vx = -Math.abs(p.vx) * 0.72; }
          if (p.y < 8) { p.y = 8; p.vy = Math.abs(p.vy) * 0.72; }
          else if (p.y > viewH - 8) { p.y = viewH - 8; p.vy = -Math.abs(p.vy) * 0.72; }

          if (isReassembling && !p.bodyId) {
            p.alpha = Math.max(0, p.alpha - dt * 1.1);
          }
        }
      }

      if (eggState.timer >= eggState.duration - 0.35 && !eggState.reassembled) {
        eggState.reassembled = true;
        for (const b of bodies) {
          injectPulse(b.x, b.y, 76, -3.0);
        }
      }
      return;
    }

    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      b.morphClock += dt;
      // Elastic spring scale for bouncy pop-up arrival (falls back cleanly when settled)
      if (Math.abs(b.targetScale - b.scale) > 0.002 || Math.abs(b.vScale || 0) > 0.002) {
        const accel = (b.targetScale - b.scale) * 230 - (b.vScale || 0) * 15;
        b.vScale = (b.vScale || 0) + accel * dt;
        b.scale = Math.max(0.02, b.scale + b.vScale * dt);
      } else {
        b.scale = b.targetScale;
        b.vScale = 0;
      }

      const r = Math.max(42, Math.min(Math.min(viewW, viewH) * 0.32, bodyRadius(b) * 0.64));

      if (eggState.mode === "chaos") {
        b.vy += 210 * dt;

        if (pointer.active && pointer.smoothX > -4000) {
          const dx = b.x - pointer.smoothX;
          const dy = b.y - pointer.smoothY;
          const dist = Math.hypot(dx, dy);
          const hitR = r + 36;
          if (dist < hitR && dist > 0.1) {
            const pSpeed = Math.hypot(pointer.vx, pointer.vy);
            if (pSpeed > 80) {
              b.vx += pointer.vx * 0.22 * Math.min(1, dt * 12);
              b.vy += pointer.vy * 0.22 * Math.min(1, dt * 12) - 25 * dt;
              b.vRot += pointer.vx * 0.004 * Math.min(1, dt * 10);
            } else {
              const push = (1 - dist / hitR) * 190 * dt;
              b.vx += (dx / dist) * push;
              b.vy += (dy / dist) * push;
            }
          }
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += b.vRot * dt;
        b.vRot *= Math.pow(0.988, dt * 60);

        const bounce = 0.78;
        let hit = false;
        if (b.x < r) {
          b.x = r;
          b.vx = Math.abs(b.vx) * bounce;
          b.vRot += b.vy * 0.0025;
          hit = true;
        } else if (b.x > viewW - r) {
          b.x = viewW - r;
          b.vx = -Math.abs(b.vx) * bounce;
          b.vRot -= b.vy * 0.0025;
          hit = true;
        }
        if (b.y < r) {
          b.y = r;
          b.vy = Math.abs(b.vy) * bounce;
          hit = true;
        } else if (b.y > viewH - r) {
          b.y = viewH - r;
          b.vy = -Math.abs(b.vy) * bounce;
          if (Math.abs(b.vy) < 100) b.vy = -randRange(125, 195);
          b.vRot += b.vx * 0.002;
          hit = true;
        }
        if (hit && eggState.rippleCooldown <= 0) {
          injectPulse(b.x, b.y, 68, -2.0);
          eggState.rippleCooldown = 0.14;
        }
      } else if (eggState.mode === "hyper") {
        // Gentle swirling flight + steady morphing across the 24-figure gallery
        b.vx += Math.cos(elapsed * 0.75 + b.id * 1.7) * 52 * dt;
        b.vy += Math.sin(elapsed * 0.65 + b.id * 2.1) * 52 * dt;

        const spd = Math.hypot(b.vx, b.vy) || 1;
        if (spd > 135) {
          b.vx = (b.vx / spd) * 135;
          b.vy = (b.vy / spd) * 135;
        } else if (spd < 72) {
          b.vx = (b.vx / spd) * 80;
          b.vy = (b.vy / spd) * 80;
        }

        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.rot += (Math.sin(elapsed * 1.1 + b.bobPhase) * 0.1 - b.rot) * Math.min(1, dt * 3.5);

        if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx); }
        else if (b.x > viewW - r) { b.x = viewW - r; b.vx = -Math.abs(b.vx); }
        if (b.y < r) { b.y = r; b.vy = Math.abs(b.vy); }
        else if (b.y > viewH - r) { b.y = viewH - r; b.vy = -Math.abs(b.vy); }

        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 6) b.trail.shift();
      } else if (eggState.mode === "cursor") {
        const targetX =
          pointer.active && pointer.smoothX > -4000
            ? pointer.smoothX
            : viewW * 0.5 + Math.cos(elapsed * 0.85) * viewW * 0.25;
        const targetY =
          pointer.active && pointer.smoothY > -4000
            ? pointer.smoothY
            : viewH * 0.5 + Math.sin(elapsed * 1.15) * viewH * 0.22;

        b.orbitAngle += b.orbitSpeed * dt;
        const goalX = targetX + Math.cos(b.orbitAngle) * b.orbitRadius;
        const goalY = targetY + Math.sin(b.orbitAngle) * b.orbitRadius;

        if (eggState.repelTimer > 0) {
          const dx = b.x - targetX;
          const dy = b.y - targetY;
          const dist = Math.hypot(dx, dy) || 1;
          b.vx += (dx / dist) * 950 * dt;
          b.vy += (dy / dist) * 950 * dt;
        } else {
          const dx = goalX - b.x;
          const dy = goalY - b.y;
          b.vx += dx * 6.0 * dt;
          b.vy += dy * 6.0 * dt;
        }

        const damp = Math.pow(0.9, dt * 60);
        b.vx *= damp;
        b.vy *= damp;
        b.x += b.vx * dt;
        b.y += b.vy * dt;

        const targetRot = Math.max(-0.35, Math.min(0.35, b.vx * 0.0009));
        b.rot += (targetRot - b.rot) * Math.min(1, dt * 6);

        if (b.x < r * 0.6) { b.x = r * 0.6; b.vx = Math.abs(b.vx) * 0.75; }
        else if (b.x > viewW - r * 0.6) { b.x = viewW - r * 0.6; b.vx = -Math.abs(b.vx) * 0.75; }
        if (b.y < r * 0.6) { b.y = r * 0.6; b.vy = Math.abs(b.vy) * 0.75; }
        else if (b.y > viewH - r * 0.6) { b.y = viewH - r * 0.6; b.vy = -Math.abs(b.vy) * 0.75; }

        if (eggState.rippleCooldown <= 0) {
          const speed = Math.hypot(b.vx, b.vy);
          if (speed > 80) {
            injectPulse(b.x, b.y, 54, -Math.min(1.6, speed * 0.004));
          }
        }

        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 6) b.trail.shift();
      } else {
        // Default calm free-floating anywhere across the site
        const spd = Math.hypot(b.vx, b.vy) || 1;
        const targetSpd = 17;
        if (spd > 28) {
          const nextSpd = spd + (targetSpd - spd) * Math.min(1, dt * 2.4);
          b.vx = (b.vx / spd) * nextSpd;
          b.vy = (b.vy / spd) * nextSpd;
        } else if (spd < 10) {
          b.vx = (b.vx / spd) * 14;
          b.vy = (b.vy / spd) * 14;
        }

        const wander = Math.sin(elapsed * 0.23 + b.bobPhase) * 0.14 * dt;
        const cosW = Math.cos(wander);
        const sinW = Math.sin(wander);
        const nvx = b.vx * cosW - b.vy * sinW;
        const nvy = b.vx * sinW + b.vy * cosW;
        b.vx = nvx;
        b.vy = nvy;

        b.x += b.vx * dt;
        b.y += b.vy * dt;

        b.rot *= Math.pow(0.92, dt * 60);
        if (Math.abs(b.rot) < 0.002) b.rot = 0;

        if (b.x < r) { b.x = r; b.vx = Math.abs(b.vx); }
        else if (b.x > viewW - r) { b.x = viewW - r; b.vx = -Math.abs(b.vx); }
        if (b.y < r) { b.y = r; b.vy = Math.abs(b.vy); }
        else if (b.y > viewH - r) { b.y = viewH - r; b.vy = -Math.abs(b.vy); }
      }
    }

    if (eggState.mode === "cursor" && eggState.rippleCooldown <= 0) {
      eggState.rippleCooldown = 0.14;
    }

    // Pairwise collision / separation between the 2 figures
    if (bodies.length === 2) {
      const a = bodies[0];
      const b = bodies[1];
      const ra = bodyRadius(a) * 0.62;
      const rb = bodyRadius(b) * 0.62;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      const minDist = ra + rb;

      if (dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = minDist - dist;

        if (eggState.mode === "chaos") {
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const e = 0.82;
            const jImp = -(1 + e) * velAlongNormal * 0.5;
            a.vx -= jImp * nx;
            a.vy -= jImp * ny;
            b.vx += jImp * nx;
            b.vy += jImp * ny;

            const tangentSpin = (rvx * -ny + rvy * nx) * 0.004;
            a.vRot += tangentSpin;
            b.vRot -= tangentSpin;

            if (eggState.rippleCooldown <= 0) {
              injectPulse((a.x + b.x) * 0.5, (a.y + b.y) * 0.5, 76, -2.5);
              eggState.rippleCooldown = 0.14;
            }
          }
        } else {
          const strength = eggState.mode === "hyper" ? 60 : 28;
          const push = (overlap / minDist) * strength * dt;
          a.vx -= nx * push;
          a.vy -= ny * push;
          b.vx += nx * push;
          b.vy += ny * push;
        }
      }
    }
  }

  // ==========================================================================
  // Render Floating Figures & Shattered ASCII Particles
  // ==========================================================================
  function drawMorphRing(cx, cy, radius, morph, pulse, ringRGB) {
    ctx.save();
    ctx.strokeStyle = `rgba(${ringRGB},${(pulse * 0.18).toFixed(3)})`;
    ctx.lineWidth = 0.7;
    ctx.setLineDash([2, 8]);
    ctx.lineDashOffset = -morph * 42;
    const rx = radius * (1.08 + pulse * 0.12);
    const ry = radius * 0.34;
    for (const tilt of [-0.36, 0.36]) {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, tilt, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.font = "8px monospace";
    for (let k = 0; k < 16; k++) {
      const ang = (k / 16) * Math.PI * 2 + morph * 2;
      ctx.fillStyle = `rgba(${ringRGB},${(pulse * 0.24).toFixed(3)})`;
      ctx.fillText(k % 2 ? "1" : "0", cx + Math.cos(ang) * rx * 1.06, cy + Math.sin(ang) * ry * 1.35);
    }
    ctx.restore();
  }

  function drawSculptures(t) {
    if (!scenePool.length) return;
    const pal = getThemePalette();
    const dark = pal.dark;
    const glyphRGB = pal.glyphRGB;
    const tileRGB = pal.tileRGB;
    const ringRGB = pal.ringRGB;

    // Draw outgoing swelling/popping figures, pop rings, and radial sparks
    for (let i = 0; i < popFx.outgoing.length; i++) {
      const o = popFx.outgoing[i];
      const sprite = getSprite(o.sceneIdx);
      const sceneObj = scenePool[o.sceneIdx];
      if (!sprite || !sceneObj || o.scale <= 0.02) continue;
      const scaleMult = o.sizeScale * o.scale * viewportScale();
      ctx.save();
      ctx.translate(o.x, o.y);
      if (o.rot) ctx.rotate(o.rot);
      ctx.globalAlpha = Math.max(0, Math.min(0.95, o.alpha * sceneObj.alphaBoost));
      ctx.drawImage(
        sprite.canvas,
        -sprite.anchorX * scaleMult,
        -sprite.anchorY * scaleMult,
        sprite.width * scaleMult,
        sprite.height * scaleMult
      );
      ctx.restore();
    }

    for (let i = 0; i < popFx.rings.length; i++) {
      const rg = popFx.rings[i];
      const p = rg.life / rg.maxLife;
      const a = (1 - p) * (1 - p) * 0.42;
      ctx.save();
      ctx.strokeStyle = `rgba(${ringRGB}, ${a.toFixed(3)})`;
      ctx.lineWidth = 1.4 - p * 0.8;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if (popFx.sparks.length) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < popFx.sparks.length; i++) {
        const sp = popFx.sparks[i];
        const p = sp.life / sp.maxLife;
        const a = sp.alpha * (1 - p) * (1 - p);
        if (a <= 0.01) continue;
        ctx.save();
        ctx.translate(sp.x, sp.y);
        ctx.rotate(sp.rot);
        ctx.font = `${sp.size.toFixed(1)}px Menlo, "JetBrains Mono", monospace`;
        ctx.fillStyle = `rgba(${glyphRGB}, ${a.toFixed(3)})`;
        ctx.fillText(sp.ch, 0, 0);
        ctx.restore();
      }
      ctx.restore();
    }

    // Explode mode: draw scattered tumbling ASCII characters
    if (eggState.mode === "explode" && !eggState.reassembled) {
      ctx.save();
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (let i = 0; i < eggState.particles.length; i++) {
        const p = eggState.particles[i];
        if (p.alpha <= 0.01) continue;
        const distFromCenter = Math.abs(p.x - readCenter);
        const legibility = 0.42 + Math.min(0.58, Math.max(0, (distFromCenter - 250) / 140));
        const a = p.alpha * legibility;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.font = `${p.size.toFixed(1)}px Menlo, "JetBrains Mono", monospace`;
        ctx.fillStyle = `rgba(${glyphRGB},${a.toFixed(3)})`;
        ctx.fillText(p.ch, 0, 0);
        ctx.restore();
      }
      ctx.restore();
      return;
    }

    ctx.textBaseline = "top";

    for (let i = 0; i < bodies.length; i++) {
      const body = bodies[i];
      const { currentIdx, nextIdx, current, next, morph } = getActiveScenePair(body);
      if (!current || !next) continue;

      const bobX =
        eggState.mode === "chaos" || eggState.mode === "cursor"
          ? 0
          : Math.sin(t * body.bobFreq * 0.65 + body.bobPhase) * (body.bobAmp * 0.7);
      const bobY =
        eggState.mode === "chaos" || eggState.mode === "cursor"
          ? 0
          : Math.sin(t * body.bobFreq + body.bobPhase * 1.3) * body.bobAmp;

      const cx = body.x + bobX;
      const cy = body.y + bobY;
      const localZ = sampleDisplacement(cx, cy);
      const drawY = cy - localZ * 0.22;

      const pulse = Math.sin(morph * Math.PI);
      const radius = bodyRadius(body);

      if ((eggState.mode === "cursor" || eggState.mode === "hyper") && body.trail.length > 2) {
        ctx.save();
        ctx.strokeStyle = `rgba(${ringRGB}, ${dark ? 0.14 : 0.11})`;
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 6]);
        ctx.beginPath();
        ctx.moveTo(body.trail[0].x, body.trail[0].y);
        for (let k = 1; k < body.trail.length; k++) {
          ctx.lineTo(body.trail[k].x, body.trail[k].y);
        }
        ctx.stroke();
        ctx.restore();
      }

      if (morph > 0) {
        drawMorphRing(cx, drawY, radius, morph, pulse, ringRGB);
      }

      const bothShaded =
        current.style === "shaded" &&
        next.style === "shaded" &&
        current.rowCount === 64 &&
        next.rowCount === 64;

      const useDirectMorph =
        morph > 0 && bothShaded && Math.abs(body.rot) < 0.02 && body.scale > 0.85;

      if (useDirectMorph) {
        const cell = current.baseCell * body.sizeScale * body.scale * viewportScale();
        const originX = cx - current.centerX * cell;
        const originY = cy - current.centerY * cell * 1.5;
        ctx.font = `${cell * 1.6}px monospace`;

        for (let y = 0; y < 64; y++) {
          const rowA = current.rows[y] || "";
          const rowB = next.rows[y] || "";
          for (let x = 0; x < 96; x++) {
            const a = x < rowA.length ? rowA[x] : " ";
            const b = x < rowB.length ? rowB[x] : " ";
            if (a === " " && b === " ") continue;
            const noise = ((x * 19 + y * 29) % 29) / 29;
            const cut = 0.12 + (y / 64) * 0.62 + noise * 0.16;
            let ch = morph > cut ? b : a;
            const onEdge = Math.abs(morph - cut) < 0.052;
            if (onEdge) ch = "01:#"[(x + y) % 4];
            if (ch === " ") continue;

            const baseX = originX + x * cell;
            const baseY = originY + y * cell * 1.5;
            const z = sampleDisplacement(baseX, baseY);
            const px = baseX;
            const py = baseY - z * 0.15;

            const distFromCenter = Math.abs(px - readCenter);
            const legibility = 0.38 + Math.min(0.62, Math.max(0, (distFromCenter - 255) / 140));
            const aVal = body.alpha * legibility * (onEdge ? 0.56 : 1 - pulse * 0.12);

            ctx.fillStyle = `rgba(${tileRGB},${(aVal * 0.13).toFixed(3)})`;
            ctx.fillRect(px, py, cell, cell * 1.5);
            ctx.fillStyle = `rgba(${glyphRGB},${aVal.toFixed(3)})`;
            ctx.fillText(ch, px, py);
          }
        }
      } else {
        const distFromCenter = Math.abs(cx - readCenter);
        const legibility = 0.38 + Math.min(0.62, Math.max(0, (distFromCenter - 235) / 155));
        const scaleMult = body.sizeScale * body.scale * viewportScale();

        const drawSprite = (sceneIdx, sceneObj, alpha, clipMode) => {
          if (alpha <= 0.005) return;
          const sprite = getSprite(sceneIdx);
          if (!sprite) return;
          ctx.save();
          ctx.translate(cx, drawY);
          if (body.rot !== 0) ctx.rotate(body.rot);

          const drawW = sprite.width * scaleMult;
          const drawH = sprite.height * scaleMult;
          const offX = -sprite.anchorX * scaleMult;
          const offY = -sprite.anchorY * scaleMult;

          // Smooth vertical scanline wipe during cross-style morphs
          if (clipMode) {
            const wipeY = offY + drawH * morph;
            ctx.beginPath();
            if (clipMode === "below") {
              ctx.rect(offX - 4, wipeY, drawW + 8, offY + drawH - wipeY + 4);
            } else {
              ctx.rect(offX - 4, offY - 4, drawW + 8, wipeY - offY + 4);
            }
            ctx.clip();
          }

          ctx.globalAlpha = Math.max(0, Math.min(0.95, alpha * sceneObj.alphaBoost));
          ctx.drawImage(sprite.canvas, offX, offY, drawW, drawH);
          ctx.restore();
        };

        const baseAlpha = body.alpha * legibility;
        if (morph > 0) {
          drawSprite(currentIdx, current, baseAlpha * (1 - morph * 0.35), "below");
          drawSprite(nextIdx, next, baseAlpha * (0.35 + morph * 0.65), "above");
        } else {
          drawSprite(currentIdx, current, baseAlpha, null);
        }
      }
    }
  }

  function renderFrame(t) {
    ctx.clearRect(0, 0, viewW, viewH);
    drawDeformedGrid();
    if (showSculptures) drawSculptures(t);
  }

  function resize() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    const colEl = document.querySelector(".reading-col");
    const rect = colEl ? colEl.getBoundingClientRect() : null;
    anchorX = rect ? rect.left : (viewW - 650) / 2;
    anchorY = rect ? rect.top : 60;
    readCenter = rect ? rect.left + rect.width * 0.5 : viewW * 0.5;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(viewW * dpr));
    canvas.height = Math.max(1, Math.floor(viewH * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    allocateGrid();
    if (showSculptures) {
      if (!bodies.length && !popFx.outgoing.length && !popFx.pending.length) {
        initSculptures();
      } else {
        for (const b of bodies) clampBodyToViewport(b);
      }
    }
    renderFrame(elapsed);
  }

  let elapsed = 0;
  let lastTime = performance.now();
  let rafId = 0;

  function tick(now) {
    const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    if (!paused) {
      elapsed += dt;
      stepPhysics(dt);
      if (showSculptures) stepSculptures(dt);
      renderFrame(elapsed);
      rafId = requestAnimationFrame(tick);
    } else {
      rafId = 0;
    }
  }

  function startLoop() {
    if (!paused && !rafId) {
      lastTime = performance.now();
      rafId = requestAnimationFrame(tick);
    }
  }

  window.addEventListener(
    "pointermove",
    (e) => {
      pointer.active = true;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
    },
    { passive: true }
  );

  window.addEventListener(
    "pointerdown",
    (e) => {
      pointer.active = true;
      pointer.x = e.clientX;
      pointer.y = e.clientY;
      if (!paused) {
        injectPulse(e.clientX, e.clientY, 68, -3.8);

        if (eggState.mode === "chaos") {
          for (const b of bodies) {
            const dx = b.x - e.clientX;
            const dy = b.y - e.clientY;
            const dist = Math.hypot(dx, dy) || 1;
            if (dist < 300) {
              const force = (1 - dist / 300) * 260;
              b.vx += (dx / dist) * force;
              b.vy += (dy / dist) * force - 110;
              b.vRot += randRange(-2.0, 2.0);
            }
          }
        } else if (eggState.mode === "cursor") {
          eggState.repelTimer = 0.28;
          injectPulse(e.clientX, e.clientY, 95, -4.5);
        } else if (eggState.mode === "explode") {
          for (let i = 0; i < eggState.particles.length; i++) {
            const p = eggState.particles[i];
            const dx = p.x - e.clientX;
            const dy = p.y - e.clientY;
            const d = Math.hypot(dx, dy) || 1;
            if (d < 200) {
              const kick = (1 - d / 200) * 210;
              p.vx += (dx / d) * kick;
              p.vy += (dy / d) * kick;
            }
          }
        }
      }
    },
    { passive: true }
  );

  document.addEventListener("pointerleave", () => {
    pointer.active = false;
  });

  window.addEventListener("blur", () => {
    pointer.active = false;
  });

  if (motionBtn) {
    motionBtn.addEventListener("click", () => {
      paused = !paused;
      lastTime = performance.now();
      try {
        localStorage.setItem(MOTION_KEY, paused ? "1" : "0");
      } catch {}
      syncMotionBtn();
      renderFrame(elapsed);
      if (!paused) startLoop();
    });
  }

  window.addEventListener("pb:themechange", () => {
    invalidateSprites();
    if (showSculptures && scenePool.length) {
      const nextGroup = getSceneGroupForTheme(getThemeName());
      if (nextGroup !== activeSceneGroup) {
        transitionSceneGroup(nextGroup);
      }
    }
    renderFrame(elapsed);
  });
  window.addEventListener("resize", resize);
  window.addEventListener("beforeunload", () => cancelAnimationFrame(rafId));

  // Public extensible hook so future easter eggs across the site can target specific modes
  window.PB_STAGE = {
    modes: EASTER_MODES.slice(),
    modeLabels: { ...MODE_LABELS },
    maxBodies: MAX_BODIES,
    pulse: injectPulse,
    triggerEasterEgg,
    resetEasterEgg,
    getActiveMode: () => eggState.mode,
    getActiveBodyCount: () => bodies.length,
    getActiveSceneNames: () => bodies.map((b) => scenePool[b.order[b.sceneCursor % b.order.length]]?.name),
    getSculptureNames: () => scenePool.map((s) => s.name),
  };

  syncMotionBtn();
  resize();
  startLoop();
})();
