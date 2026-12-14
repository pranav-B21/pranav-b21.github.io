(() => {
  const mount = document.getElementById("music-mount");
  if (!mount) return;

  const CACHE_KEY = "pb-last-track";
  const cfg = (window.SITE_CONFIG && window.SITE_CONFIG.music) || {};
  const profileUrl = cfg.profileUrl || "https://open.spotify.com/";
  const endpointUrl = (cfg.endpointUrl || "").trim();
  const lastFmUser = (cfg.lastFmUser || "").trim();
  const lastFmApiKey = (cfg.lastFmApiKey || "").trim();
  const placeholder = cfg.placeholder || null;

  const fmtClock = (ms) => {
    const safe = Math.max(0, ms || 0);
    const min = Math.floor(safe / 60000);
    const sec = String(Math.floor(safe / 1000) % 60).padStart(2, "0");
    return `${min}:${sec}`;
  };

  function getCoverPalette() {
    const t = document.documentElement.getAttribute("data-theme");
    if (t === "liverpool") return { dark: true, bg: "#1c0d10", ink: "236,176,178" };
    if (t === "barca") return { dark: true, bg: "#101933", ink: "154,188,248" };
    if (t === "dark") return { dark: true, bg: "#161c24", ink: "158,190,224" };
    return { dark: false, bg: "#f4f6f7", ink: "66,87,115" };
  }

  function buildFloatingNotes() {
    const host = document.createElement("span");
    host.className = "fx-notes";
    host.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 6; i++) {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "13");
      svg.setAttribute("height", "13");
      svg.setAttribute("viewBox", "0 0 16 16");
      svg.setAttribute("fill", "none");
      svg.setAttribute("stroke", "currentColor");
      svg.setAttribute("stroke-width", "1");
      svg.setAttribute("stroke-linecap", "round");
      svg.setAttribute("stroke-linejoin", "round");
      svg.style.animationDelay = `${(0.62 + i * 0.27).toFixed(2)}s`;
      svg.innerHTML =
        i % 2
          ? '<path d="M6 11V3l7-1v8M6 5l7-1" /><ellipse cx="4" cy="12" rx="2" ry="1.5" /><ellipse cx="11" cy="11" rx="2" ry="1.5" />'
          : '<path d="M9 11V2c0 3 4 2 4 5" /><ellipse cx="7" cy="12" rx="2" ry="1.5" />';
      host.appendChild(svg);
    }
    return host;
  }

  function paintFallbackCover(ctx) {
    const grad = ctx.createLinearGradient(0, 0, 24, 16);
    grad.addColorStop(0, "#1c3144");
    grad.addColorStop(0.52, "#bf5700");
    grad.addColorStop(1, "#1ed760");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 24, 16);

    ctx.fillStyle = "#141d26";
    ctx.beginPath();
    ctx.arc(12, 8, 6.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#5b7e9f";
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.arc(12, 8, 4.3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = "#e38c3b";
    ctx.beginPath();
    ctx.arc(12, 8, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f4f6f7";
    ctx.fillRect(11.4, 7.4, 1.2, 1.2);
  }

  function attachCoverCanvas(canvas, anchor, coverUrl) {
    const out = canvas.getContext("2d");
    if (!out) return () => {};

    let disposed = false;
    let queued = 0;
    let loaded = false;
    let prevPt = null;
    let stepCarry = 0;
    let cachedPixels = null;

    const createBuffer = () => {
      const c = document.createElement("canvas");
      c.width = 168;
      c.height = 168;
      return c;
    };

    const asciiBuf = createBuffer();
    const colorBuf = createBuffer();
    const maskBuf = createBuffer();
    const compositeBuf = createBuffer();

    const asciiCtx = asciiBuf.getContext("2d");
    const colorCtx = colorBuf.getContext("2d");
    const maskCtx = maskBuf.getContext("2d");
    const compCtx = compositeBuf.getContext("2d");
    maskCtx.globalCompositeOperation = "lighter";

    function renderAsciiLayer() {
      if (!cachedPixels) return;
      const pal = getCoverPalette();
      const dark = pal.dark;
      asciiCtx.fillStyle = pal.bg;
      asciiCtx.fillRect(0, 0, 168, 168);
      asciiCtx.font = "11px monospace";
      asciiCtx.textBaseline = "top";
      const ramp = " .,:;+%S#@";
      const inkRGB = pal.ink;

      for (let y = 0; y < 16; y++) {
        for (let x = 0; x < 24; x++) {
          const i = (y * 24 + x) * 4;
          const lum =
            (cachedPixels[i] * 0.2126 +
              cachedPixels[i + 1] * 0.7152 +
              cachedPixels[i + 2] * 0.0722) /
            255;
          const tone = dark ? lum : 1 - lum;
          asciiCtx.fillStyle = `rgba(${inkRGB},${(0.22 + tone * 0.7).toFixed(3)})`;
          asciiCtx.fillText(ramp[Math.min(ramp.length - 1, Math.floor(tone * ramp.length))], x * 7, y * 10.5);
        }
      }
    }

    function composite() {
      queued = 0;
      if (disposed || !loaded) return;
      out.clearRect(0, 0, 168, 168);
      out.drawImage(asciiBuf, 0, 0);
      if (anchor.matches(":focus-visible")) {
        out.drawImage(colorBuf, 0, 0);
        return;
      }
      compCtx.clearRect(0, 0, 168, 168);
      compCtx.globalCompositeOperation = "source-over";
      compCtx.drawImage(colorBuf, 0, 0);
      compCtx.globalCompositeOperation = "destination-in";
      compCtx.drawImage(maskBuf, 0, 0);
      out.drawImage(compositeBuf, 0, 0);
    }

    function schedule() {
      if (!queued) queued = requestAnimationFrame(composite);
    }

    function dab(x, y) {
      const grad = maskCtx.createRadialGradient(x, y, 12, x, y, 18);
      grad.addColorStop(0, "rgba(255,255,255,0.06)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      maskCtx.fillStyle = grad;
      maskCtx.fillRect(x - 18, y - 18, 36, 36);
    }

    const onPointer = (e) => {
      if (!loaded) return;
      const box = canvas.getBoundingClientRect();
      const pt = {
        x: ((e.clientX - box.left) * 168) / box.width,
        y: ((e.clientY - box.top) * 168) / box.height,
      };
      if (!prevPt) {
        dab(pt.x, pt.y);
        stepCarry = 0;
      } else {
        const dist = Math.hypot(pt.x - prevPt.x, pt.y - prevPt.y);
        if (dist > 0) {
          for (let d = 4 - stepCarry; d <= dist; d += 4) {
            const u = d / dist;
            dab(prevPt.x + (pt.x - prevPt.x) * u, prevPt.y + (pt.y - prevPt.y) * u);
          }
          stepCarry = (stepCarry + dist) % 4;
        }
      }
      prevPt = pt;
      schedule();
    };

    const onLeave = () => {
      prevPt = null;
      stepCarry = 0;
    };

    const onThemeChange = () => {
      renderAsciiLayer();
      schedule();
    };

    canvas.addEventListener("pointerenter", onPointer);
    canvas.addEventListener("pointermove", onPointer);
    canvas.addEventListener("pointerleave", onLeave);
    anchor.addEventListener("focus", schedule);
    anchor.addEventListener("blur", schedule);
    window.addEventListener("pb:themechange", onThemeChange);

    function ingestSample(sampleCanvas) {
      if (disposed) return;
      const sctx = sampleCanvas.getContext("2d");
      cachedPixels = sctx.getImageData(0, 0, 24, 16).data;

      // Quantize distinct palette swatches for floating note accents
      const hist = new Map();
      for (let i = 0; i < cachedPixels.length; i += 4) {
        const r = cachedPixels[i];
        const g = cachedPixels[i + 1];
        const b = cachedPixels[i + 2];
        const luma = r * 0.2126 + g * 0.7152 + b * 0.0722;
        if (luma < 28 || luma > 215) continue;
        const bin = `${r >> 5},${g >> 5},${b >> 5}`;
        const cur = hist.get(bin) || { n: 0, r: 0, g: 0, b: 0 };
        cur.n++;
        cur.r += r;
        cur.g += g;
        cur.b += b;
        hist.set(bin, cur);
      }

      const ranked = [...hist.values()]
        .sort((a, b) => b.n - a.n)
        .map((c) => [Math.round(c.r / c.n), Math.round(c.g / c.n), Math.round(c.b / c.n)]);

      const swatches = [];
      for (const rgb of ranked) {
        if (swatches.every((o) => Math.hypot(rgb[0] - o[0], rgb[1] - o[1], rgb[2] - o[2]) > 64)) {
          swatches.push(rgb);
        }
        if (swatches.length === 4) break;
      }
      if (!swatches.length) swatches.push([66, 110, 148]);

      for (let k = 1; k <= 6; k++) {
        anchor.style.setProperty(`--note-c${k}`, `rgb(${swatches[(k - 1) % swatches.length].join(",")})`);
      }

      colorCtx.imageSmoothingEnabled = false;
      colorCtx.drawImage(sampleCanvas, 0, 0, 168, 168);
      renderAsciiLayer();
      loaded = true;
      schedule();
    }

    const sample = document.createElement("canvas");
    sample.width = 24;
    sample.height = 16;

    if (coverUrl) {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = () => {
        if (disposed) return;
        try {
          sample.getContext("2d").drawImage(img, 0, 0, 24, 16);
          ingestSample(sample);
        } catch {
          paintFallbackCover(sample.getContext("2d"));
          ingestSample(sample);
        }
      };
      img.onerror = () => {
        if (disposed) return;
        paintFallbackCover(sample.getContext("2d"));
        ingestSample(sample);
      };
      img.src = coverUrl;
    } else {
      paintFallbackCover(sample.getContext("2d"));
      ingestSample(sample);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(queued);
      canvas.removeEventListener("pointerenter", onPointer);
      canvas.removeEventListener("pointermove", onPointer);
      canvas.removeEventListener("pointerleave", onLeave);
      anchor.removeEventListener("focus", schedule);
      anchor.removeEventListener("blur", schedule);
      window.removeEventListener("pb:themechange", onThemeChange);
    };
  }

  let activeTrack = null;
  let detachCover = null;
  let barRefs = null;
  let activeKey = "";

  function readCached() {
    try {
      const parsed = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (parsed && parsed.title && typeof parsed.songUrl === "string") {
        return { ...parsed, status: "idle" };
      }
    } catch {}
    return null;
  }

  function updateClock() {
    if (!barRefs || !activeTrack || !activeTrack.durationMs) return;
    const total = activeTrack.durationMs;
    const delta =
      activeTrack.status === "playing"
        ? Math.max(0, Date.now() - (activeTrack.fetchedAt || Date.now()))
        : 0;
    const elapsed = Math.min(total, (activeTrack.progressMs || 0) + delta);
    barRefs.elapsedEl.textContent = fmtClock(elapsed);
    barRefs.barEl.setAttribute("aria-valuenow", String(Math.round(elapsed / 1000)));
    barRefs.fillEl.style.width = `${(elapsed / total) * 100}%`;
  }

  function renderCard(track) {
    activeTrack = track;
    if (!track || !track.songUrl) {
      if (detachCover) {
        detachCover();
        detachCover = null;
      }
      activeKey = "";
      barRefs = null;
      mount.innerHTML = "";
      const p = document.createElement("p");
      p.className = "music-fallback";
      const a = document.createElement("a");
      a.href = profileUrl;
      a.target = "_blank";
      a.rel = "noreferrer";
      a.textContent = track && track.status === "idle" ? "♫ Nothing playing right now" : "♫ My Spotify ↗";
      a.appendChild(buildFloatingNotes());
      p.appendChild(a);
      mount.appendChild(p);
      return;
    }

    const coverSrc = track.coverUrl || track.albumImageUrl || "";
    const sig = `${track.status}|${track.title}|${track.artist}|${coverSrc}|${track.songUrl}`;
    if (sig === activeKey) {
      updateClock();
      return;
    }
    activeKey = sig;

    if (detachCover) {
      detachCover();
      detachCover = null;
    }
    barRefs = null;
    mount.innerHTML = "";

    const card = document.createElement("aside");
    card.className = "music-widget";
    card.setAttribute(
      "aria-label",
      track.status === "playing" ? "Currently listening on Spotify" : "Recently listened on Spotify"
    );

    const coverLink = document.createElement("a");
    coverLink.className = "music-cover-link";
    coverLink.href = track.songUrl;
    coverLink.target = "_blank";
    coverLink.rel = "noreferrer";
    coverLink.setAttribute("aria-label", `Open ${track.title} on Spotify`);

    const canvas = document.createElement("canvas");
    canvas.width = 168;
    canvas.height = 168;
    canvas.className = "music-cover";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", `ASCII album cover${track.album ? ` for ${track.album}` : ""}`);
    coverLink.append(canvas, buildFloatingNotes());
    card.appendChild(coverLink);

    const meta = document.createElement("div");
    meta.className = "music-meta";

    const statusLine = document.createElement("span");
    statusLine.className = "music-status";
    const statusLabel =
      track.statusText || (track.status === "playing" ? "Listening now" : "Last played");
    statusLine.appendChild(document.createTextNode(`${statusLabel} · `));

    const profileAnchor = document.createElement("a");
    profileAnchor.href = profileUrl;
    profileAnchor.target = "_blank";
    profileAnchor.rel = "noreferrer";
    profileAnchor.textContent = "My Spotify ↗";
    profileAnchor.appendChild(buildFloatingNotes());
    statusLine.appendChild(profileAnchor);
    meta.appendChild(statusLine);

    const trackAnchor = document.createElement("a");
    trackAnchor.className = "music-track";
    trackAnchor.href = track.songUrl;
    trackAnchor.target = "_blank";
    trackAnchor.rel = "noreferrer";
    const titleSpan = document.createElement("span");
    titleSpan.className = "music-track-label";
    titleSpan.textContent = track.title;
    trackAnchor.append(titleSpan, buildFloatingNotes());
    meta.appendChild(trackAnchor);

    const artistEl = document.createElement("span");
    artistEl.className = "music-artist";
    artistEl.textContent = track.artist || "";
    meta.appendChild(artistEl);

    const total = track.durationMs || 0;
    if (total > 0 && (track.status === "playing" || track.statusText)) {
      const barWrap = document.createElement("div");
      barWrap.className = "music-bar";
      const elapsedEl = document.createElement("span");
      const barEl = document.createElement("div");
      barEl.className = "music-progress";
      barEl.setAttribute("role", "progressbar");
      barEl.setAttribute("aria-label", "Track progress");
      barEl.setAttribute("aria-valuemin", "0");
      barEl.setAttribute("aria-valuemax", String(Math.round(total / 1000)));
      const fillEl = document.createElement("span");
      barEl.appendChild(fillEl);
      const totalEl = document.createElement("span");
      totalEl.textContent = fmtClock(total);
      barWrap.append(elapsedEl, barEl, totalEl);
      meta.appendChild(barWrap);
      barRefs = { elapsedEl, barEl, fillEl, totalEl };
    }

    card.appendChild(meta);
    mount.appendChild(card);

    detachCover = attachCoverCanvas(canvas, coverLink, coverSrc);
    updateClock();
  }

  let inFlight = false;

  async function poll() {
    if (inFlight || document.visibilityState !== "visible") return;
    if (!endpointUrl && !(lastFmUser && lastFmApiKey)) return;
    inFlight = true;
    try {
      if (endpointUrl) {
        const res = await fetch(endpointUrl, { cache: "no-store" });
        const data = await res.json();
        if (res.ok && data && data.title && data.songUrl) {
          const track = {
            ...data,
            coverUrl: data.coverUrl || data.albumImageUrl || "",
            fetchedAt: data.fetchedAt || Date.now(),
          };
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(track));
          } catch {}
          renderCard(track);
        } else if (activeTrack) {
          renderCard({ ...activeTrack, status: "idle" });
        }
      } else if (lastFmUser && lastFmApiKey) {
        const url = `https://ws.audioscrobbler.com/2.0/?method=user.getrecenttracks&user=${encodeURIComponent(
          lastFmUser
        )}&api_key=${encodeURIComponent(lastFmApiKey)}&format=json&limit=1`;
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();
        const item = data?.recenttracks?.track?.[0];
        if (res.ok && item && item.name) {
          const imgs = item.image || [];
          const cover = (imgs.find((x) => x.size === "large") || imgs[imgs.length - 1] || {})["#text"] || "";
          const playing = item["@attr"] && item["@attr"].nowplaying === "true";
          const track = {
            status: playing ? "playing" : "idle",
            title: item.name,
            artist: item.artist ? item.artist["#text"] : "",
            album: item.album ? item.album["#text"] : "",
            coverUrl: cover,
            songUrl: item.url || profileUrl,
            durationMs: 0,
            progressMs: 0,
            fetchedAt: Date.now(),
          };
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify(track));
          } catch {}
          renderCard(track);
        }
      }
    } catch {
      // Retain last known playback state quietly on transient network errors.
    } finally {
      inFlight = false;
    }
  }

  renderCard(readCached() || placeholder);

  if (endpointUrl || (lastFmUser && lastFmApiKey)) {
    void poll();
    setInterval(poll, 45000);
    setInterval(() => {
      if (document.visibilityState === "visible") updateClock();
    }, 1000);
    document.addEventListener("visibilitychange", poll);
  }
})();
