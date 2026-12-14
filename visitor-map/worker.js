/**
 * Cloudflare Worker + KV backend for the anonymous dot-matrix Visitor Map.
 *
 * Uses Cloudflare's built-in `request.cf` city/country coordinates (zero external GeoIP APIs,
 * zero IP addresses stored). Coordinates are rounded to 0.25 degrees (~25 km) for privacy.
 *
 * Cloudflare setup:
 *   1. Create a KV Namespace (e.g. `VISITORS_KV`) and bind it to this Worker as `VISITORS_KV`.
 *   2. Optionally set Worker variable `ALLOWED_ORIGIN` = `https://pranav-b21.github.io`.
 *   3. Paste the deployed Worker URL into `visitorMap.endpointUrl` in `assets/js/site-config.js`.
 */

const STORE_KEY = "visitor_locations_v1";
const MAX_BUCKETS = 450;

function corsHeaders(request, env) {
  const configured = env.ALLOWED_ORIGIN || "*";
  const reqOrigin = request.headers.get("Origin");
  const allowOrigin =
    configured === "*" || !reqOrigin
      ? configured
      : reqOrigin === configured ||
          reqOrigin.startsWith("http://127.0.0.1") ||
          reqOrigin.startsWith("http://localhost")
        ? reqOrigin
        : configured;

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    Vary: "Origin",
  };
}

function sendJson(data, status, request, env) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...corsHeaders(request, env),
    },
  });
}

function summarize(store) {
  const locations = Object.values(store.buckets || {})
    .sort((a, b) => (b.lastSeen || 0) - (a.lastSeen || 0))
    .slice(0, MAX_BUCKETS);

  const countries = new Set(locations.map((loc) => loc.country).filter(Boolean)).size;
  return {
    totalVisits: store.totalVisits || 0,
    cities: locations.length,
    countries,
    locations,
  };
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    }

    if (!env.VISITORS_KV) {
      return sendJson({ error: "VISITORS_KV binding missing" }, 503, request, env);
    }

    let store = { totalVisits: 0, buckets: {} };
    try {
      const raw = await env.VISITORS_KV.get(STORE_KEY, "json");
      if (raw && typeof raw === "object" && raw.buckets) {
        store = raw;
      }
    } catch {
      store = { totalVisits: 0, buckets: {} };
    }

    if (request.method === "POST") {
      const cf = request.cf || {};
      const lat = Number(cf.latitude);
      const lng = Number(cf.longitude);

      if (Number.isFinite(lat) && Number.isFinite(lng)) {
        // Bucket coordinates to ~0.25 degrees so only city-level positions are persisted
        const rLat = Math.round(lat * 4) / 4;
        const rLng = Math.round(lng * 4) / 4;
        const city = typeof cf.city === "string" && cf.city ? cf.city : "";
        const region = typeof cf.regionCode === "string" && cf.regionCode ? cf.regionCode : "";
        const country = typeof cf.country === "string" && cf.country ? cf.country : "";

        const key = `${rLat.toFixed(2)},${rLng.toFixed(2)}`;
        const existing = store.buckets[key];
        const labelParts = [city || region || country || "Visitor", country].filter(Boolean);
        const label =
          labelParts.length > 1 && labelParts[0] !== labelParts[1]
            ? `${labelParts[0]}, ${labelParts[1]}`
            : labelParts[0] || "Visitor";

        store.buckets[key] = {
          lat: rLat,
          lng: rLng,
          label,
          country,
          count: (existing?.count || 0) + 1,
          lastSeen: Date.now(),
        };
        store.totalVisits = (store.totalVisits || 0) + 1;

        // Trim oldest entries if map exceeds MAX_BUCKETS
        const keys = Object.keys(store.buckets);
        if (keys.length > MAX_BUCKETS) {
          keys
            .sort((a, b) => (store.buckets[b].lastSeen || 0) - (store.buckets[a].lastSeen || 0))
            .slice(MAX_BUCKETS)
            .forEach((k) => delete store.buckets[k]);
        }

        await env.VISITORS_KV.put(STORE_KEY, JSON.stringify(store));
      }
    }

    return sendJson(summarize(store), 200, request, env);
  },
};
