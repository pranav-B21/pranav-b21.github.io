// Central site configuration for live music playback and project media previews.
window.SITE_CONFIG = {
  music: {
    profileUrl: "https://open.spotify.com/",

    // Option 1 (Recommended): Cloudflare Worker URL from `spotify-proxy/worker.js`
    endpointUrl: "",

    // Option 2 (Zero-backend static option): Last.fm username + public read-only API key
    lastFmUser: "",
    lastFmApiKey: "",

    // Displayed until an endpoint or Last.fm account is configured. Set to null for a plain link.
    placeholder: {
      status: "idle",
      statusText: "On rotation",
      title: "Spotify not connected yet",
      artist: "Add endpointUrl in site-config.js · brush cover for color",
      songUrl: "https://open.spotify.com/",
      album: "On Rotation",
      coverUrl: "",
      durationMs: 214000,
      progressMs: 128000,
    },
  },

  // Add screenshots (.png/.jpg/.webp) or demo videos (.mp4/.webm) for each project.
  media: {
    strikerl: {
      title: "StrikeRL — 17-DOF Humanoid Soccer Control",
      // Place your rollout in assets/media/ and switch to:
      // kind: "video", src: "assets/media/strikerl-demo.mp4", poster: "assets/media/strikerl-poster.png"
      // or:
      // kind: "image", src: "assets/media/strikerl.png"
      kind: "slot",
      src: "",
      poster: "",
      slotText: "demo video / img",
      caption:
        "Target-conditioned Brax PPO policy on MuJoCo/MJX — 17-DOF standing humanoid striking at 5.3 m/s within 9 cm of target.",
      href: "projects/strikerl.html",
      hrefLabel: "Read case study →",
    },
    recurse: {
      title: "Recurse — Recursive Language Model MCP Server",
      kind: "image",
      src: "recurs_ss.png",
      poster: "",
      caption:
        "Local RLM CLI offloading codebase analysis to Qwen 3.5 via Ollama to extend Claude Code context by 10M+ tokens.",
      href: "https://github.com/pranav-B21/recurse",
      hrefLabel: "View on GitHub ↗",
    },
    apanto: {
      title: "Apanto — Intelligent AI Model Router",
      kind: "image",
      src: "apanto_ss.png",
      poster: "",
      caption:
        "Multi-provider prompt router scoring latency, cost, and accuracy across OpenAI, Anthropic, Gemini, DeepSeek, Groq, and self-hosted Hugging Face models.",
      href: "https://github.com/pranav-B21/Apanto",
      hrefLabel: "View on GitHub ↗",
    },
  },
};
