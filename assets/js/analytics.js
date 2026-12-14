// Loads Cloudflare Web Analytics privately when a beacon token is configured.
// Skips local development hosts so local previews do not pollute traffic stats.
(() => {
  const token = (window.SITE_CONFIG?.analytics?.cloudflareToken || "").trim();
  if (!token) return;

  const host = window.location.hostname;
  if (
    window.location.protocol === "file:" ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "::1" ||
    host === ""
  ) {
    return;
  }

  const beacon = document.createElement("script");
  beacon.type = "module";
  beacon.src = "https://static.cloudflareinsights.com/beacon.min.js";
  beacon.setAttribute("data-cf-beacon", JSON.stringify({ token }));
  document.head.appendChild(beacon);
})();
