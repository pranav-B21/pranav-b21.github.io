(() => {
  const mediaMap = (window.SITE_CONFIG && window.SITE_CONFIG.media) || {};

  const modal = document.getElementById("preview-modal");
  const modalTitle = document.getElementById("preview-modal-title");
  const modalStage = document.getElementById("preview-modal-stage");
  const modalCaption = document.getElementById("preview-modal-caption");
  const modalLink = document.getElementById("preview-modal-link");
  const modalClose = document.getElementById("preview-modal-close");

  function fillThumb(btn, item) {
    btn.innerHTML = "";
    btn.classList.remove("is-slot");

    if (item && item.kind === "video" && item.src) {
      const video = document.createElement("video");
      video.src = item.src;
      if (item.poster) video.poster = item.poster;
      video.muted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;
      video.preload = "metadata";
      btn.appendChild(video);

      const badge = document.createElement("span");
      badge.className = "thumb-badge";
      badge.textContent = "▶";
      btn.appendChild(badge);
      return;
    }

    if (item && item.kind === "image" && item.src) {
      const img = document.createElement("img");
      img.src = item.src;
      img.alt = item.title || "Project preview";
      img.loading = "lazy";
      btn.appendChild(img);
      return;
    }

    btn.classList.add("is-slot");
    const holder = document.createElement("span");
    holder.className = "thumb-placeholder";
    holder.innerHTML = `
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="1.5" y="3" width="13" height="10" rx="1.5" />
        <path d="M6.5 6.2 10 8l-3.5 1.8V6.2Z" />
      </svg>
      <span>${(item && item.slotText) || "media slot"}</span>
    `;
    btn.appendChild(holder);
  }

  function openPreview(key) {
    if (!modal || !modalStage) return;
    const item = mediaMap[key];
    if (!item) return;

    if (modalTitle) modalTitle.textContent = item.title || key;
    if (modalCaption) modalCaption.textContent = item.caption || "";
    if (modalLink) {
      if (item.href) {
        modalLink.href = item.href;
        modalLink.textContent = item.hrefLabel || "Open ↗";
        const external = /^https?:\/\//.test(item.href);
        modalLink.target = external ? "_blank" : "_self";
        modalLink.rel = external ? "noreferrer" : "";
        modalLink.hidden = false;
      } else {
        modalLink.hidden = true;
      }
    }

    modalStage.innerHTML = "";
    if (item.kind === "video" && item.src) {
      const video = document.createElement("video");
      video.src = item.src;
      if (item.poster) video.poster = item.poster;
      video.controls = true;
      video.autoplay = true;
      video.playsInline = true;
      modalStage.appendChild(video);
    } else if (item.kind === "image" && item.src) {
      const img = document.createElement("img");
      img.src = item.src;
      img.alt = item.title || "Project preview";
      modalStage.appendChild(img);
    } else {
      const empty = document.createElement("div");
      empty.className = "preview-modal-empty";
      empty.innerHTML = `
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <rect x="2.5" y="4.5" width="19" height="15" rx="2" />
          <path d="M10 9.5 15 12l-5 2.5v-5Z" />
        </svg>
        <p>Drop a screenshot or video into <code>assets/media/</code> and point <code>media.${key}</code> in <code>assets/js/site-config.js</code> to it.</p>
      `;
      modalStage.appendChild(empty);
    }

    modal.showModal();
  }

  function closePreview() {
    if (!modal) return;
    const vid = modalStage && modalStage.querySelector("video");
    if (vid) vid.pause();
    modal.close();
  }

  document.querySelectorAll(".thumb-btn[data-media-key]").forEach((btn) => {
    const key = btn.dataset.mediaKey;
    fillThumb(btn, mediaMap[key]);
    btn.addEventListener("click", () => openPreview(key));
  });

  if (modalClose) modalClose.addEventListener("click", closePreview);
  if (modal) {
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closePreview();
    });
    modal.addEventListener("cancel", () => {
      const vid = modalStage && modalStage.querySelector("video");
      if (vid) vid.pause();
    });
  }

  // Hydrate full-width banners on project write-up pages
  document.querySelectorAll(".writeup-media[data-media-key]").forEach((frame) => {
    const key = frame.dataset.mediaKey;
    const prefix = frame.dataset.pathPrefix || "";
    const item = mediaMap[key];
    if (!item || !item.src || item.kind === "slot") return;

    const src = /^https?:\/\//.test(item.src) ? item.src : `${prefix}${item.src}`;
    frame.innerHTML = "";
    if (item.kind === "video") {
      const video = document.createElement("video");
      video.src = src;
      if (item.poster) {
        video.poster = /^https?:\/\//.test(item.poster) ? item.poster : `${prefix}${item.poster}`;
      }
      video.controls = true;
      video.muted = true;
      video.loop = true;
      video.autoplay = true;
      video.playsInline = true;
      frame.appendChild(video);
    } else if (item.kind === "image") {
      const img = document.createElement("img");
      img.src = src;
      img.alt = item.title || "Project preview";
      frame.appendChild(img);
    }
  });
})();
