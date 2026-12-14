# Live Spotify Setup (Static GitHub Pages)

Your site is hosted statically on GitHub Pages (`pranav-b21.github.io`), so private Spotify OAuth refresh tokens belong in a tiny serverless proxy rather than in client-side JS.

## Option 1 — Cloudflare Worker (Recommended, Free Tier)

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) and add `http://127.0.0.1:8888/callback` as a Redirect URI.
2. Mint a read-only PKCE refresh token locally (never commit it):
   ```bash
   node scripts/connect-spotify.mjs YOUR_SPOTIFY_CLIENT_ID
   ```
3. Deploy `spotify-proxy/worker.js` to Cloudflare Workers and set these secrets:
   - `SPOTIFY_CLIENT_ID`
   - `SPOTIFY_REFRESH_TOKEN`
   - `ALLOWED_ORIGIN` = `https://pranav-b21.github.io`
4. Open `assets/js/site-config.js` and set `music.profileUrl` and `music.endpointUrl`.

## Option 2 — Last.fm (Zero Backend)

1. Link your Spotify account in [Last.fm Settings → Applications](https://www.last.fm/settings/applications).
2. Create a free read-only API key at [Last.fm API](https://www.last.fm/api/account/create).
3. In `assets/js/site-config.js`, set `music.lastFmUser`, `music.lastFmApiKey`, and `music.profileUrl`.

## Live Visitor Map (Cloudflare Worker + KV, Free Tier)

Because GitHub Pages is static, recording visitor locations across sessions uses a tiny Cloudflare Worker (`visitor-map/worker.js`) with Cloudflare's built-in `request.cf` geolocation (no external GeoIP API keys and no IP addresses stored):

1. In the [Cloudflare Dashboard](https://dash.cloudflare.com/), go to **Storage & Databases → Workers KV** and create a namespace named `VISITORS_KV`.
2. Create a new Worker using `visitor-map/worker.js`, bind your KV namespace as variable name `VISITORS_KV`, and optionally set environment variable `ALLOWED_ORIGIN` = `https://pranav-b21.github.io`.
3. Paste the deployed Worker URL into `visitorMap.endpointUrl` in `assets/js/site-config.js`.

## Adding Project Screenshots or Videos

Drop any image (`.png`/`.jpg`/`.webp`) or video (`.mp4`/`.webm`) into `assets/media/` and update `media` in `assets/js/site-config.js`:

```js
strikerl: {
  title: "StrikeRL — 17-DOF Humanoid Soccer Control",
  kind: "video", // or "image"
  src: "assets/media/strikerl-demo.mp4",
  poster: "assets/media/strikerl-poster.png", // optional
  caption: "...",
  href: "projects/strikerl.html",
  hrefLabel: "Read case study →",
}
```
