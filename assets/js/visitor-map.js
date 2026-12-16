(() => {
  const mount = document.getElementById("visitor-map-mount");
  if (!mount) return;

  const cfg = window.SITE_CONFIG?.visitorMap || {};
  const endpoint = (cfg.endpointUrl || "").trim();
  const CACHE_KEY = "pb-visitor-map";
  const LOGGED_KEY = "pb-unique-visit-logged-v1";
  const IGNORE_KEY = "pb-visitor-ignore";

  // Geographic viewport (crops Antarctica so populated continents fill the canvas cleanly)
  const LON_MIN = -175;
  const LON_MAX = 180;
  const LAT_MAX = 80;
  const LAT_MIN = -56;

  // Simplified real-world (lon, lat) continent polygons matching equirectangular projection
  const LAND_POLYS = [
    // North & Central America
    [[-168,66],[-162,70],[-140,70],[-126,71],[-110,69],[-94,69],[-82,66],[-78,62],[-64,60],[-55,52],[-60,46],[-66,44],[-70,42],[-74,40],[-76,35],[-81,31],[-80,25],[-82,25],[-83,29],[-89,30],[-97,26],[-96,19],[-87,21],[-88,16],[-83,10],[-78,8],[-80,8],[-85,10],[-92,15],[-105,20],[-110,24],[-114,31],[-117,32],[-123,38],[-125,43],[-125,49],[-131,54],[-138,59],[-150,60],[-161,58],[-166,60]],
    // Greenland
    [[-52,60],[-43,60],[-35,66],[-22,71],[-18,77],[-24,82],[-44,83],[-60,81],[-72,77],[-56,70],[-53,64]],
    // Baffin / Arctic Canada
    [[-82,70],[-65,67],[-63,63],[-72,63],[-79,66]],
    // Caribbean
    [[-85,22],[-74,20],[-75,21],[-84,23]],
    // South America
    [[-78,9],[-72,12],[-62,10],[-50,1],[-35,-6],[-38,-14],[-41,-22],[-48,-26],[-53,-34],[-58,-38],[-65,-43],[-68,-52],[-70,-55],[-75,-50],[-73,-41],[-71,-30],[-70,-18],[-77,-12],[-81,-5],[-80,1]],
    // UK & Ireland
    [[-6,50],[2,51],[1,54],[-2,58],[-6,58],[-5,54]],
    [[-10,52],[-6,52],[-6,55],[-9,55]],
    // Iceland
    [[-24,64],[-14,64],[-14,66],[-23,66]],
    // Europe & Scandinavia
    [[-9,37],[-9,43],[-2,43],[-5,48],[2,51],[8,54],[10,58],[5,60],[10,64],[16,69],[28,71],[32,68],[25,65],[22,60],[18,59],[13,55],[20,55],[24,59],[30,60],[40,66],[58,69],[60,55],[48,46],[40,44],[30,46],[26,41],[23,38],[20,40],[14,45],[16,41],[12,42],[8,44],[3,42],[-2,37],[-6,36]],
    // Africa
    [[-17,15],[-13,28],[-6,36],[10,37],[12,33],[20,32],[32,31],[35,28],[43,12],[51,12],[49,4],[41,-2],[40,-12],[35,-24],[28,-33],[18,-34],[15,-26],[12,-16],[9,-4],[9,4],[2,6],[-8,5],[-16,11]],
    // Madagascar
    [[44,-25],[47,-25],[50,-14],[49,-12],[44,-18]],
    // Asia & Middle East & India & SE Asia
    [[35,37],[27,37],[27,41],[40,44],[48,46],[60,55],[58,69],[74,73],[104,77],[136,72],[162,70],[178,66],[170,60],[160,59],[156,51],[142,54],[135,44],[130,38],[127,35],[122,40],[119,35],[122,30],[116,22],[109,20],[109,12],[104,10],[101,14],[99,7],[103,2],[100,5],[96,16],[91,22],[86,20],[80,8],[77,8],[72,21],[66,25],[56,26],[48,30],[52,24],[59,22],[53,16],[44,13],[39,21],[35,29]],
    // Sri Lanka
    [[80,6],[82,7],[81,10],[80,9]],
    // Japan
    [[130,31],[136,33],[141,36],[145,44],[141,44],[137,37],[131,34]],
    // Taiwan & Philippines
    [[120,22],[122,22],[122,25],[120,25]],
    [[120,14],[124,18],[126,11],[125,6],[122,7],[120,11]],
    // Indonesia & New Guinea
    [[96,5],[100,2],[105,-6],[103,-6],[98,0]],
    [[105,-6],[115,-8],[114,-9],[105,-7]],
    [[109,-3],[117,-4],[119,5],[115,6],[110,1]],
    [[131,-2],[141,-2],[150,-10],[147,-10],[138,-6],[132,-4]],
    // Australia & Tasmania
    [[114,-22],[122,-17],[130,-12],[136,-12],[142,-11],[146,-18],[153,-28],[152,-37],[140,-38],[136,-35],[128,-32],[115,-34],[113,-26]],
    [[145,-41],[148,-41],[147,-43],[145,-43]],
    // New Zealand
    [[167,-46],[173,-41],[178,-37],[176,-36],[172,-43],[167,-46]],
  ];

  // Coarse client-side timezone fallback for local preview before Worker is deployed
  const TZ_FALLBACK = {
    "America/Chicago": { lat: 30.27, lng: -97.74, label: "Austin, US", country: "US" },
    "America/New_York": { lat: 40.71, lng: -74.01, label: "New York, US", country: "US" },
    "America/Los_Angeles": { lat: 37.77, lng: -122.42, label: "San Francisco, US", country: "US" },
    "America/Denver": { lat: 39.74, lng: -104.99, label: "Denver, US", country: "US" },
    "America/Toronto": { lat: 43.65, lng: -79.38, label: "Toronto, CA", country: "CA" },
    "America/Vancouver": { lat: 49.28, lng: -123.12, label: "Vancouver, CA", country: "CA" },
    "America/Sao_Paulo": { lat: -23.55, lng: -46.63, label: "São Paulo, BR", country: "BR" },
    "Europe/London": { lat: 51.51, lng: -0.13, label: "London, GB", country: "GB" },
    "Europe/Paris": { lat: 48.86, lng: 2.35, label: "Paris, FR", country: "FR" },
    "Europe/Berlin": { lat: 52.52, lng: 13.4, label: "Berlin, DE", country: "DE" },
    "Asia/Kolkata": { lat: 12.97, lng: 77.59, label: "Bengaluru, IN", country: "IN" },
    "Asia/Tokyo": { lat: 35.68, lng: 139.69, label: "Tokyo, JP", country: "JP" },
    "Asia/Singapore": { lat: 1.35, lng: 103.82, label: "Singapore, SG", country: "SG" },
    "Asia/Seoul": { lat: 37.57, lng: 126.98, label: "Seoul, KR", country: "KR" },
    "Australia/Sydney": { lat: -33.87, lng: 151.21, label: "Sydney, AU", country: "AU" },
  };

  function pointInPoly(lon, lat, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const xi = poly[i][0], yi = poly[i][1];
      const xj = poly[j][0], yj = poly[j][1];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi) {
        inside = !inside;
      }
    }
    return inside;
  }

  function isLand(lon, lat) {
    for (let i = 0; i < LAND_POLYS.length; i++) {
      if (pointInPoly(lon, lat, LAND_POLYS[i])) return true;
    }
    return false;
  }

  // Precompute normalized dot-matrix world points once
  const GRID_COLS = 96;
  const GRID_ROWS = 40;
  const landDots = [];
  for (let r = 0; r < GRID_ROWS; r++) {
    const ny = (r + 0.5) / GRID_ROWS;
    const lat = LAT_MAX - ny * (LAT_MAX - LAT_MIN);
    for (let c = 0; c < GRID_COLS; c++) {
      const nx = (c + 0.5) / GRID_COLS;
      const lon = LON_MIN + nx * (LON_MAX - LON_MIN);
      if (isLand(lon, lat)) {
        landDots.push([nx, ny]);
      }
    }
  }

  function project(lat, lng, w, h, padX, padY) {
    const nx = (Math.max(LON_MIN, Math.min(LON_MAX, lng)) - LON_MIN) / (LON_MAX - LON_MIN);
    const ny = (LAT_MAX - Math.max(LAT_MIN, Math.min(LAT_MAX, lat))) / (LAT_MAX - LAT_MIN);
    return {
      x: padX + nx * (w - padX * 2),
      y: padY + ny * (h - padY * 2),
    };
  }

  function getMapPalette() {
    const t = document.documentElement.getAttribute("data-theme");
    if (t === "liverpool") {
      return {
        axis: "rgba(218, 86, 104, 0.09)",
        land: "rgba(218, 130, 140, 0.25)",
        pin: "240, 196, 77",
        hoverCore: "#fff5d6",
      };
    }
    if (t === "barca") {
      return {
        axis: "rgba(78, 132, 232, 0.095)",
        land: "rgba(116, 160, 236, 0.25)",
        pin: "237, 192, 44",
        hoverCore: "#ff5c93",
      };
    }
    if (t === "dark") {
      return {
        axis: "rgba(130, 162, 198, 0.07)",
        land: "rgba(148, 178, 212, 0.24)",
        pin: "138, 186, 238",
        hoverCore: "#e6f0ff",
      };
    }
    return {
      axis: "rgba(106, 125, 148, 0.08)",
      land: "rgba(74, 96, 122, 0.23)",
      pin: "46, 98, 158",
      hoverCore: "#1d4f8c",
    };
  }

  function isMotionPaused() {
    try {
      const saved = localStorage.getItem("pb-motion-paused");
      if (saved === "1") return true;
      if (saved === "0") return false;
    } catch {}
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  // Build DOM
  const head = document.createElement("div");
  head.className = "visitor-head";
  const title = document.createElement("span");
  title.id = "visitors-heading";
  title.className = "visitor-title";
  title.textContent = "Visitors";
  const statsEl = document.createElement("span");
  statsEl.className = "visitor-stats";
  head.append(title, statsEl);

  const wrap = document.createElement("div");
  wrap.className = "visitor-canvas-wrap";

  const canvas = document.createElement("canvas");
  canvas.className = "visitor-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "World map showing locations of website visitors");

  const tip = document.createElement("div");
  tip.className = "visitor-tip";
  tip.hidden = true;

  wrap.append(canvas, tip);
  mount.append(head, wrap);

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  let locations = [];
  let isLive = false;
  let hoveredIdx = -1;
  let width = 550;
  let height = 200;

  function buildFallbackLocations() {
    const base = [
      { lat: 30.27, lng: -97.74, label: "Austin, US", country: "US", count: 1, home: true },
    ];
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const match = TZ_FALLBACK[tz];
      if (match && match.label !== "Austin, US") {
        base.push({ ...match, count: 1, local: true });
      }
    } catch {}
    return base;
  }

  function updateSummary(meta) {
    if (isLive && meta) {
      const visitors =
        meta.uniqueVisitors || meta.totalVisits || locations.reduce((sum, l) => sum + (l.count || 1), 0);
      const cities = meta.cities || locations.length;
      const countries = meta.countries || new Set(locations.map((l) => l.country).filter(Boolean)).size;
      const visitorWord = visitors === 1 ? "visitor" : "visitors";
      const cityWord = cities === 1 ? "city" : "cities";
      const countryWord = countries === 1 ? "country" : "countries";
      statsEl.textContent = `${visitors} ${visitorWord} · ${cities} ${cityWord} · ${countries} ${countryWord}`;
    } else {
      statsEl.textContent = "Austin, TX · live map ready";
    }
  }

  function readCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  function writeCache(data) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
    } catch {}
  }

  async function loadVisitors() {
    if (!endpoint) {
      isLive = false;
      locations = buildFallbackLocations();
      updateSummary(null);
      return;
    }

    const cached = readCache();
    if (cached && Array.isArray(cached.locations) && cached.locations.length) {
      isLive = true;
      locations = cached.locations;
      updateSummary(cached);
    }

    try {
      let alreadyLogged = false;
      let ignored = false;
      try {
        alreadyLogged = localStorage.getItem(LOGGED_KEY) === "1";
        ignored = localStorage.getItem(IGNORE_KEY) === "1";
      } catch {}

      const host = window.location.hostname;
      const isLocalHost =
        window.location.protocol === "file:" ||
        host === "localhost" ||
        host === "127.0.0.1" ||
        host === "::1";

      const method = !alreadyLogged && !ignored && !isLocalHost ? "POST" : "GET";
      const res = await fetch(endpoint, { method, cache: "no-store" });
      if (!res.ok) throw new Error("visitor endpoint unavailable");
      const data = await res.json();

      if (method === "POST") {
        try {
          localStorage.setItem(LOGGED_KEY, "1");
        } catch {}
      }

      if (Array.isArray(data.locations) && data.locations.length) {
        isLive = true;
        locations = data.locations;
        writeCache(data);
        updateSummary(data);
      } else {
        isLive = false;
        locations = buildFallbackLocations();
        updateSummary(null);
      }
    } catch {
      if (!locations.length) {
        isLive = false;
        locations = buildFallbackLocations();
        updateSummary(null);
      }
    }
  }

  function resize() {
    const rect = wrap.getBoundingClientRect();
    width = Math.max(260, Math.round(rect.width || 550));
    height = Math.round(width * 0.42);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw(performance.now() * 0.001);
  }

  function draw(t) {
    const pal = getMapPalette();
    const padX = 10;
    const padY = 10;
    ctx.clearRect(0, 0, width, height);

    // Subtle equirectangular reference lines (equator & prime meridian)
    ctx.strokeStyle = pal.axis;
    ctx.lineWidth = 1;
    const eq = project(0, 0, width, height, padX, padY);
    ctx.beginPath();
    ctx.moveTo(padX, eq.y);
    ctx.lineTo(width - padX, eq.y);
    ctx.moveTo(eq.x, padY);
    ctx.lineTo(eq.x, height - padY);
    ctx.stroke();

    // Dot-matrix continent silhouette
    ctx.fillStyle = pal.land;
    const dotR = width < 380 ? 1.05 : 1.25;
    for (let i = 0; i < landDots.length; i++) {
      const px = padX + landDots[i][0] * (width - padX * 2);
      const py = padY + landDots[i][1] * (height - padY * 2);
      ctx.beginPath();
      ctx.arc(px, py, dotR, 0, Math.PI * 2);
      ctx.fill();
    }

    // Plot visitor pins
    const pinColor = pal.pin;
    const pulseActive = !isMotionPaused();

    for (let i = 0; i < locations.length; i++) {
      const loc = locations[i];
      const pt = project(loc.lat, loc.lng, width, height, padX, padY);
      const weight = Math.min(2.6, Math.log2((loc.count || 1) + 1) * 0.7);
      const r = 2.3 + weight * 0.8;
      const isHovered = i === hoveredIdx;

      // Soft pulsing ring on recent / hovered pins
      if (isHovered || (pulseActive && i < 6)) {
        const phase = (t * 0.55 + i * 0.27) % 1;
        const ringR = r + (isHovered ? 6 : phase * 11);
        const ringA = isHovered ? 0.55 : (1 - phase) * 0.4;
        ctx.strokeStyle = `rgba(${pinColor}, ${ringA.toFixed(3)})`;
        ctx.lineWidth = isHovered ? 1.3 : 1;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Soft outer halo
      ctx.fillStyle = `rgba(${pinColor}, ${isHovered ? 0.34 : 0.18})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r + 2.4, 0, Math.PI * 2);
      ctx.fill();

      // Core beacon dot
      ctx.fillStyle = isHovered ? pal.hoverCore : `rgba(${pinColor}, 0.92)`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function findNearestPin(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const mx = clientX - rect.left;
    const my = clientY - rect.top;
    const padX = 10;
    const padY = 10;

    let bestIdx = -1;
    let bestDist = 18;
    let bestPt = null;

    for (let i = 0; i < locations.length; i++) {
      const pt = project(locations[i].lat, locations[i].lng, width, height, padX, padY);
      const d = Math.hypot(pt.x - mx, pt.y - my);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
        bestPt = pt;
      }
    }
    return { bestIdx, bestPt };
  }

  function showTip(idx, pt) {
    if (idx < 0 || !pt) {
      tip.hidden = true;
      return;
    }
    const loc = locations[idx];
    let suffix = "";
    if (isLive) {
      const n = loc.count || 1;
      suffix = ` · ${n} ${n === 1 ? "visitor" : "visitors"}`;
    } else if (loc.home) {
      suffix = " · home base";
    } else if (loc.local) {
      suffix = " · you";
    }

    tip.textContent = `${loc.label}${suffix}`;
    tip.hidden = false;
    const clampedX = Math.max(56, Math.min(width - 56, pt.x));
    const placeBelow = pt.y < 34;
    tip.style.left = `${clampedX}px`;
    tip.style.top = `${placeBelow ? pt.y + 14 : pt.y - 12}px`;
    tip.dataset.pos = placeBelow ? "below" : "above";
  }

  canvas.addEventListener("pointermove", (e) => {
    const { bestIdx, bestPt } = findNearestPin(e.clientX, e.clientY);
    hoveredIdx = bestIdx;
    canvas.style.cursor = bestIdx >= 0 ? "pointer" : "default";
    showTip(bestIdx, bestPt);
    draw(performance.now() * 0.001);
  });

  canvas.addEventListener("pointerleave", () => {
    hoveredIdx = -1;
    tip.hidden = true;
    draw(performance.now() * 0.001);
  });

  canvas.addEventListener("click", (e) => {
    const { bestIdx, bestPt } = findNearestPin(e.clientX, e.clientY);
    hoveredIdx = bestIdx;
    showTip(bestIdx, bestPt);
    draw(performance.now() * 0.001);
  });

  // Gentle animation loop for pulsing pins (pauses cleanly when hidden or paused)
  let rafId = 0;
  function frame(now) {
    if (!document.hidden && !isMotionPaused()) {
      draw(now * 0.001);
    }
    rafId = requestAnimationFrame(frame);
  }

  async function refreshVisitors() {
    if (!endpoint || document.hidden) return;
    try {
      const res = await fetch(endpoint, { method: "GET", cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.locations) && data.locations.length) {
        isLive = true;
        locations = data.locations;
        writeCache(data);
        updateSummary(data);
        draw(performance.now() * 0.001);
      }
    } catch {}
  }

  window.addEventListener("pb:themechange", () => draw(performance.now() * 0.001));
  window.addEventListener("resize", resize);
  window.addEventListener("beforeunload", () => cancelAnimationFrame(rafId));

  loadVisitors().then(() => draw(performance.now() * 0.001));
  if (endpoint) {
    window.setInterval(refreshVisitors, 30000);
  }
  resize();
  rafId = requestAnimationFrame(frame);
})();
