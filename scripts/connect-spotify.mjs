#!/usr/bin/env node
/**
 * One-time local PKCE helper to mint a read-only Spotify refresh token
 * for `spotify-proxy/worker.js` (no client secret required).
 *
 * Usage:
 *   1. Add `http://127.0.0.1:8888/callback` as a Redirect URI in Spotify Developer Dashboard.
 *   2. Run: node scripts/connect-spotify.mjs YOUR_SPOTIFY_CLIENT_ID
 *   3. Open the printed URL, approve access, and copy the printed refresh token
 *      into your Cloudflare Worker secret (`wrangler secret put SPOTIFY_REFRESH_TOKEN`).
 */

import http from "node:http";
import crypto from "node:crypto";

const clientId = process.argv[2];
if (!clientId) {
  console.error("Usage: node scripts/connect-spotify.mjs <SPOTIFY_CLIENT_ID>");
  process.exit(1);
}

const redirectUri = "http://127.0.0.1:8888/callback";
const scope = "user-read-currently-playing user-read-recently-played";
const state = crypto.randomBytes(16).toString("hex");
const verifier = crypto.randomBytes(64).toString("base64url");
const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");

const authUrl = new URL("https://accounts.spotify.com/authorize");
authUrl.searchParams.set("client_id", clientId);
authUrl.searchParams.set("response_type", "code");
authUrl.searchParams.set("redirect_uri", redirectUri);
authUrl.searchParams.set("scope", scope);
authUrl.searchParams.set("state", state);
authUrl.searchParams.set("code_challenge_method", "S256");
authUrl.searchParams.set("code_challenge", challenge);

console.log("\nOpen this URL in your browser to authorize read-only Spotify access:\n");
console.log(authUrl.toString(), "\n");

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", redirectUri);
  if (url.pathname !== "/callback") {
    res.writeHead(404).end("Not found");
    return;
  }

  if (url.searchParams.get("state") !== state) {
    res.writeHead(400).end("State mismatch");
    server.close();
    return;
  }

  const code = url.searchParams.get("code");
  if (!code) {
    res.writeHead(400).end("Missing authorization code");
    server.close();
    return;
  }

  try {
    const tokenRes = await fetch("https://accounts.spotify.com/api/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: verifier,
      }),
    });
    const data = await tokenRes.json();
    if (!tokenRes.ok || !data.refresh_token) {
      res.writeHead(500).end("Token exchange failed. Check terminal output.");
      console.error("Spotify token error:", data);
      server.close();
      return;
    }

    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end("Authorized! Return to your terminal and store the refresh token in Cloudflare Workers.");
    console.log("Success! Save these as Cloudflare Worker secrets (do NOT commit them):\n");
    console.log("  SPOTIFY_CLIENT_ID     =", clientId);
    console.log("  SPOTIFY_REFRESH_TOKEN =", data.refresh_token, "\n");
  } catch (err) {
    res.writeHead(500).end("Unexpected error");
    console.error(err);
  } finally {
    server.close();
  }
});

server.listen(8888, "127.0.0.1");
setTimeout(() => server.close(), 15 * 60 * 1000).unref();
