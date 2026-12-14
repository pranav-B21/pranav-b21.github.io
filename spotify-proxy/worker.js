/**
 * Cloudflare Worker endpoint returning live Spotify playback metadata for static sites.
 *
 * Configure Worker secrets:
 *   SPOTIFY_CLIENT_ID
 *   SPOTIFY_REFRESH_TOKEN
 *   SPOTIFY_CLIENT_SECRET   (optional when using PKCE tokens)
 *   ALLOWED_ORIGIN          (optional; defaults to "*")
 */

let cachedAccess = null;
let cachedPayload = null;

function sendJson(data, status, origin) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      Vary: "Origin",
    },
  });
}

function shapeTrack(item, status, progressMs) {
  return {
    status,
    title: item.name,
    artist: (item.artists || []).map((a) => a.name).join(", "),
    album: item.album?.name || "",
    coverUrl: item.album?.images?.[0]?.url || "",
    songUrl: item.external_urls.spotify,
    durationMs: item.duration_ms || 0,
    progressMs: progressMs || 0,
    fetchedAt: Date.now(),
  };
}

async function getAccessToken(env) {
  if (cachedAccess && cachedAccess.expiresAt > Date.now()) {
    return cachedAccess.token;
  }
  const form = new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: env.SPOTIFY_REFRESH_TOKEN,
  });
  const headers = { "Content-Type": "application/x-www-form-urlencoded" };
  if (env.SPOTIFY_CLIENT_SECRET) {
    headers.Authorization = `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`;
  } else {
    form.set("client_id", env.SPOTIFY_CLIENT_ID);
  }

  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers,
    body: form,
  });
  if (!res.ok) return null;
  const json = await res.json();
  if (typeof json.access_token !== "string") return null;

  cachedAccess = {
    token: json.access_token,
    expiresAt: Date.now() + Math.max(0, Number(json.expires_in || 3600) - 60) * 1000,
  };
  return cachedAccess.token;
}

export default {
  async fetch(request, env) {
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

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": allowOrigin,
          "Access-Control-Allow-Methods": "GET, OPTIONS",
        },
      });
    }

    if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_REFRESH_TOKEN) {
      return sendJson({ status: "unavailable" }, 503, allowOrigin);
    }

    if (cachedPayload && cachedPayload.expiresAt > Date.now()) {
      return sendJson(cachedPayload.body, 200, allowOrigin);
    }

    try {
      const token = await getAccessToken(env);
      if (!token) return sendJson({ status: "unavailable" }, 503, allowOrigin);

      const authHeader = { Authorization: `Bearer ${token}` };
      const playingRes = await fetch("https://api.spotify.com/v1/me/player/currently-playing", {
        headers: authHeader,
      });

      if (playingRes.status === 401) {
        cachedAccess = null;
        return sendJson({ status: "unavailable" }, 503, allowOrigin);
      }

      let body = { status: "idle" };
      if (playingRes.status === 200) {
        const data = await playingRes.json();
        const item = data?.item;
        if (item?.type === "track" && item?.name && item?.external_urls?.spotify) {
          body = shapeTrack(item, data.is_playing ? "playing" : "idle", data.progress_ms);
        }
      }

      if (!body.songUrl) {
        const recentRes = await fetch("https://api.spotify.com/v1/me/player/recently-played?limit=1", {
          headers: authHeader,
        });
        if (recentRes.ok) {
          const recent = await recentRes.json();
          const item = recent?.items?.[0]?.track;
          if (item?.name && item?.external_urls?.spotify) {
            body = shapeTrack(item, "idle", 0);
          }
        }
      }

      cachedPayload = { body, expiresAt: Date.now() + 20000 };
      return sendJson(body, 200, allowOrigin);
    } catch {
      return sendJson({ status: "unavailable" }, 503, allowOrigin);
    }
  },
};
