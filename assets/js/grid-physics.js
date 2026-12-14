(() => {
  const canvas = document.getElementById("ambient-stage");
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const motionBtn = document.getElementById("motion-toggle");
  const showSculptures = canvas.dataset.sculptures === "true";
  const scenes = showSculptures ? window.PB_SCENES : null;

  const MOTION_KEY = "pb-motion-paused";
  const reducedMotion =
    window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let paused = reducedMotion;
  try {
    const saved = localStorage.getItem(MOTION_KEY);
    if (saved === "1") paused = true;
    if (saved === "0") paused = false;
  } catch {}

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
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

  function resize() {
    viewW = window.innerWidth;
    viewH = window.innerHeight;
    const colEl = document.querySelector(".reading-col");
    const rect = colEl ? colEl.getBoundingClientRect() : null;
    anchorX = rect ? rect.left : (viewW - 650) / 2;
    anchorY = rect ? rect.top : 60;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.floor(viewW * dpr));
    canvas.height = Math.max(1, Math.floor(viewH * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    allocateGrid();
    renderFrame(elapsed);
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
        velocity[r * cols + c] += impulse * w;
      }
    }
  }

  function stepPhysics(dt) {
    if (!cols || !rows) return;
    const step = Math.min(dt, 0.032) * 60; // normalized to 60 Hz steps

    // Smooth pointer engagement & position
    const targetStrength = pointer.active ? 1 : 0;
    pointer.strength += (targetStrength - pointer.strength) * Math.min(1, 0.16 * step);
    if (pointer.active) {
      if (pointer.smoothX < -5000) {
        pointer.smoothX = pointer.x;
        pointer.smoothY = pointer.y;
        pointer.prevX = pointer.x;
        pointer.prevY = pointer.y;
      } else {
        pointer.smoothX += (pointer.x - pointer.smoothX) * Math.min(1, 0.34 * step);
        pointer.smoothY += (pointer.y - pointer.smoothY) * Math.min(1, 0.34 * step);
      }

      // Inject subtle traveling ripple wake proportional to cursor velocity
      const vx = pointer.smoothX - pointer.prevX;
      const vy = pointer.smoothY - pointer.prevY;
      const speed = Math.hypot(vx, vy);
      if (speed > 1.4) {
        const clamped = Math.min(speed, 20);
        injectPulse(pointer.smoothX, pointer.smoothY, 48, -clamped * 0.085);
      }
      pointer.prevX = pointer.smoothX;
      pointer.prevY = pointer.smoothY;
    }

    const waveK = 0.16;
    const springK = 0.056;
    const damping = Math.pow(0.895, step);
    const hasWell = pointer.strength > 0.005 && pointer.smoothX > -4000;
    const rLimitSq = WELL_RADIUS * WELL_RADIUS;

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
        const v = (velocity[idx] + accel * step) * damping;
        velocity[idx] = v;
        nextHeight[idx] = Math.max(-22, Math.min(16, h + v * step));
      }
    }

    // Swap height buffers
    const swap = height;
    height = nextHeight;
    nextHeight = swap;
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
    const dark = isDark();

    // Project every vertex with 3D perspective inward pinch + vertical relief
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
          // Depressed vertices pinch inward toward the depth axis and sink subtly in Y
          const persp = 1 / (1 - z * 0.0038);
          projX[idx] = focalX + (gx - focalX) * persp;
          projY[idx] = focalY + (gy - focalY) * persp - z * 0.44;
        }
      }
    }

    // 1. Directional 3D surface shading on deformed facets (gives subtle concave depth)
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

        // Key light from top-left (-0.58, -0.68, 0.45)
        const invLen = 1 / Math.hypot(-dzdx, -dzdy, 10.5);
        const nx = -dzdx * invLen;
        const ny = -dzdy * invLen;
        const shade = nx * -0.62 + ny * -0.72; // >0 lit inner wall, <0 shadowed inner wall

        const depthAlpha = Math.min(dark ? 0.11 : 0.065, energy * (dark ? 0.085 : 0.05));
        if (shade < -0.02) {
          // Shadowed wall + bowl depth
          const a = Math.min(dark ? 0.14 : 0.07, depthAlpha + Math.abs(shade) * (dark ? 0.10 : 0.055));
          ctx.fillStyle = dark
            ? `rgba(4, 10, 20, ${a.toFixed(3)})`
            : `rgba(52, 74, 99, ${a.toFixed(3)})`;
        } else {
          // Subtle lit opposite slope / ripple crest sheen
          const a = Math.min(dark ? 0.09 : 0.055, shade * (dark ? 0.11 : 0.065) + depthAlpha * 0.3);
          ctx.fillStyle = dark
            ? `rgba(142, 188, 236, ${a.toFixed(3)})`
            : `rgba(116, 152, 192, ${a.toFixed(3)})`;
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

    // 2. Quiet undisturbed base grid (batched single stroke)
    ctx.lineWidth = 1;
    ctx.strokeStyle = dark ? "rgba(130, 162, 198, 0.08)" : "rgba(106, 125, 148, 0.068)";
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

    // 3. Highlighted displaced grid segments (accentuates the 3D divot & traveling wave rings)
    for (let r = 0; r < rows; r++) {
      const rowOff = r * cols;
      for (let c = 0; c < cols - 1; c++) {
        const a = rowOff + c;
        const b = a + 1;
        const mag = Math.abs(height[a]) + Math.abs(height[b]);
        if (mag < 0.35) continue;
        const slope = Math.abs(height[b] - height[a]);
        const alpha = Math.min(dark ? 0.28 : 0.21, (dark ? 0.085 : 0.07) + mag * 0.0065 + slope * 0.018);
        ctx.strokeStyle = dark
          ? `rgba(134, 182, 232, ${alpha.toFixed(3)})`
          : `rgba(68, 98, 132, ${alpha.toFixed(3)})`;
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
        ctx.strokeStyle = dark
          ? `rgba(134, 182, 232, ${alpha.toFixed(3)})`
          : `rgba(68, 98, 132, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(projX[a], projY[a]);
        ctx.lineTo(projX[b], projY[b]);
        ctx.stroke();
      }
    }
  }

  // ==========================================================================
  // Custom 3D-Shaded Margin ASCII Sculptures (react gently to surface waves)
  // ==========================================================================
  function drawSculptures(t) {
    if (!scenes || !scenes.left?.length || !scenes.right?.length) return;
    const dark = isDark();

    ctx.textBaseline = "top";
    const marginInset = -36;
    const clampX = (x, cell) => Math.max(marginInset, Math.min(x, viewW - 96 * cell - marginInset));

    const motifs = [
      { x: clampX(anchorX + 485, 3.7), y: anchorY + 445, cell: 3.7, alpha: dark ? 0.56 : 0.62, phase: 7, list: scenes.right },
      { x: clampX(anchorX - 205, 3.3), y: anchorY + 110, cell: 3.3, alpha: dark ? 0.36 : 0.38, phase: 31, list: scenes.left },
    ];

    const glyphRGB = dark ? "150,184,220" : "58,79,106";
    const tileRGB = dark ? "120,158,198" : "106,125,148";
    const ringRGB = dark ? "138,176,216" : "100,127,157";

    for (const motif of motifs) {
      const list = motif.list;
      const driftX = Math.sin(t * 0.05 + motif.phase) * 11 + Math.sin(t * 0.024 + motif.phase * 2) * 6;
      const driftY = Math.sin(t * 0.04 + motif.phase * 0.7) * 8;

      const clock = Math.max(0, Number.isFinite(t) ? t : 0);
      const period = 11.5;
      const idx = Math.floor(clock / period) % list.length;
      const nextIdx = (idx + 1) % list.length;
      const current = list[idx];
      const next = list[nextIdx];
      if (!current?.rows || !next?.rows) continue;

      const morph = Math.max(0, Math.min(1, ((clock % period) - 9.0) / 2.5));
      const pulse = Math.sin(morph * Math.PI);
      const cell = motif.cell;

      if (morph > 0) {
        const cx = motif.x + driftX + 48 * cell;
        const cy = motif.y + driftY + 48 * cell;
        ctx.save();
        ctx.strokeStyle = `rgba(${ringRGB},${(pulse * 0.16).toFixed(3)})`;
        ctx.lineWidth = 0.65;
        ctx.setLineDash([2, 8]);
        ctx.lineDashOffset = -morph * 42;
        for (const tilt of [-0.36, 0.36]) {
          ctx.beginPath();
          ctx.ellipse(cx, cy, cell * (40 + pulse * 4), cell * 12, tilt, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.font = "8px monospace";
        for (let k = 0; k < 16; k++) {
          const ang = (k / 16) * Math.PI * 2 + morph * 2;
          ctx.fillStyle = `rgba(${ringRGB},${(pulse * 0.22).toFixed(3)})`;
          ctx.fillText(k % 2 ? "1" : "0", cx + Math.cos(ang) * cell * 43, cy + Math.sin(ang) * cell * 17);
        }
        ctx.restore();
      }

      ctx.font = `${cell * 1.6}px monospace`;
      const readCenter = anchorX + 325;

      for (let y = 0; y < 64; y++) {
        const rowA = current.rows[y] || "";
        const rowB = next.rows[y] || "";
        for (let x = 0; x < 96; x++) {
          const a = x < rowA.length ? rowA[x] : " ";
          const b = x < rowB.length ? rowB[x] : " ";
          const noise = ((x * 19 + y * 29) % 29) / 29;
          const cut = 0.12 + (y / 64) * 0.62 + noise * 0.16;
          let ch = morph > cut ? b : a;
          const onEdge = morph > 0 && Math.abs(morph - cut) < 0.052;
          if (onEdge && (a !== " " || b !== " ")) {
            ch = "01:#"[(x + y) % 4];
          }
          if (ch === " ") continue;

          const baseX = motif.x + driftX + x * cell;
          const baseY = motif.y + driftY + y * cell * 1.5;

          // Couple gently with local 3D plane displacement under the cursor
          const localZ = sampleDisplacement(baseX, baseY);
          const px = baseX;
          const py = baseY - localZ * 0.15;

          const distFromCenter = Math.abs(px - readCenter);
          const legibility = 0.40 + Math.min(0.60, Math.max(0, (distFromCenter - 260) / 140));
          const aVal = motif.alpha * legibility * (onEdge ? 0.56 : 1 - pulse * 0.12);

          ctx.fillStyle = `rgba(${tileRGB},${(aVal * 0.13).toFixed(3)})`;
          ctx.fillRect(px, py, cell, cell * 1.5);
          ctx.fillStyle = `rgba(${glyphRGB},${aVal.toFixed(3)})`;
          ctx.fillText(ch, px, py);
        }
      }
    }
  }

  function renderFrame(t) {
    ctx.clearRect(0, 0, viewW, viewH);
    drawDeformedGrid();
    if (showSculptures) drawSculptures(t);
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

  // Pointer & click listeners across the full window (canvas has pointer-events: none)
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
        // Launch a compact concentric ripple on click
        injectPulse(e.clientX, e.clientY, 74, -5.0);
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

  window.addEventListener("pb:themechange", () => renderFrame(elapsed));
  window.addEventListener("resize", resize);
  window.addEventListener("beforeunload", () => cancelAnimationFrame(rafId));

  syncMotionBtn();
  resize();
  startLoop();
})();
