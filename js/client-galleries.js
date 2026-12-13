(() => {
  const api = (window.CLIENT_GALLERY_API || "").replace(/\/$/, "");
  const params = new URLSearchParams(location.search);
  const slugFromUrl = params.get("slug") || "";
  const tokenKey = (slug) => `client-gallery:${slug}`;
  const isValidGallerySlug = (slug) => /^[a-z0-9][a-z0-9-]{0,62}$/.test(slug);

  async function login(slug, password) {
    const response = await fetch(`${api}/login/${encodeURIComponent(slug)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || "Could not open this gallery. Check the link and password.");
    sessionStorage.setItem(tokenKey(slug), body.token);
    return body;
  }

  document.querySelectorAll("[data-gallery-login]").forEach((form) => {
    const slugInput = form.elements.slug;
    const passwordInput = form.elements.password;
    if (slugInput && slugFromUrl) slugInput.value = slugFromUrl;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = form.querySelector("button[type=submit]");
      const message = form.querySelector("[role=alert]");
      const slug = (slugInput?.value || slugFromUrl).trim().toLowerCase();
      if (!isValidGallerySlug(slug)) {
        message.textContent = "Enter a valid gallery link or job name.";
        message.hidden = false;
        return;
      }
      button.disabled = true;
      message.hidden = true;
      try {
        await login(slug, passwordInput.value);
        location.href = `../client-gallery/?slug=${encodeURIComponent(slug)}`;
      } catch (error) {
        message.textContent = error.message;
        message.hidden = false;
      } finally { button.disabled = false; }
    });
  });

  const grid = document.querySelector("#client-gallery-grid");
  if (!grid) return;

  const slug = slugFromUrl.toLowerCase();
  const title = document.querySelector("#client-gallery-title");
  const count = document.querySelector("#client-gallery-count");
  const passwordPanel = document.querySelector("#gallery-password-panel");
  const content = document.querySelector("#gallery-content");
  const lowResDownload = document.querySelector("#download-all-lowres");
  const highResDownload = document.querySelector("#download-all-highres");
  const viewer = document.querySelector("#client-photo-viewer");
  const loadError = document.querySelector("#gallery-load-error");
  let photos = [];
  let current = 0;

  function addToken(url, token) {
    const target = new URL(url, api);
    target.searchParams.set("token", token);
    return target.href;
  }
  const lazyImageObserver = "IntersectionObserver" in window
    ? new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const image = entry.target;
          image.addEventListener("load", () => {
            if (window.jQuery?.fn?.isotope) window.jQuery(grid).isotope("layout");
          }, { once: true });
          image.src = image.dataset.src;
          image.removeAttribute("data-src");
          observer.unobserve(image);
        });
      }, { rootMargin: "800px 0px" })
    : null;

  function openPhoto(index) {
    current = (index + photos.length) % photos.length;
    const photo = photos[current];
    const image = viewer.querySelector("img");
    image.src = photo.url;
    image.alt = photo.name;
    viewer.querySelector(".viewer-count").textContent = `${current + 1} / ${photos.length}`;
    viewer.querySelector(".viewer-download").href = photo.downloadUrl;
    viewer.showModal();
  }
  viewer.querySelector(".viewer-close").addEventListener("click", () => viewer.close());
  viewer.querySelector(".viewer-previous").addEventListener("click", () => openPhoto(current - 1));
  viewer.querySelector(".viewer-next").addEventListener("click", () => openPhoto(current + 1));
  viewer.addEventListener("click", (event) => { if (event.target === viewer) viewer.close(); });
  document.addEventListener("keydown", (event) => {
    if (!viewer.open) return;
    if (event.key === "ArrowLeft") openPhoto(current - 1);
    if (event.key === "ArrowRight") openPhoto(current + 1);
  });

  class SessionExpiredError extends Error {}

  async function loadGallery(token) {
    const response = await fetch(`${api}/api/gallery/${encodeURIComponent(slug)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) throw new SessionExpiredError();
    if (!response.ok) throw new Error(`Gallery request failed with status ${response.status}`);
    const data = await response.json();
    title.textContent = data.title;
    photos = data.images.map((photo) => ({
      ...photo,
      url: addToken(photo.url, token),
      downloadUrl: addToken(`${api}/download/${encodeURIComponent(slug)}/${encodeURIComponent(photo.name)}`, token)
    }));
    count.textContent = `${photos.length} photographs`;
    lowResDownload.href = addToken(`${api}/download-all/${encodeURIComponent(slug)}`, token);
    lowResDownload.hidden = photos.length === 0;
    const offerHighRes = photos.length > 0 && Boolean(data.hasHighResArchive);
    highResDownload.hidden = !offerHighRes;
    if (offerHighRes) highResDownload.href = addToken(`${api}/download-highres/${encodeURIComponent(slug)}`, token);
    document.body.classList.add("client-gallery-loaded");
    if (!photos.length) {
      const empty = document.createElement("p");
      empty.className = "client-gallery-empty";
      empty.textContent = "This gallery has no photographs yet.";
      grid.replaceChildren(empty);
      return;
    }
    const sizer = document.createElement("div");
    sizer.className = "grid-sizer";
    grid.replaceChildren(sizer);
    photos.forEach((photo, index) => {
      const item = document.createElement("div");
      item.className = "p-item client-photo-item";
      const button = document.createElement("button");
      button.type = "button";
      button.className = "client-photo-button";
      button.setAttribute("aria-label", `View ${photo.name}`);
      const image = document.createElement("img");
      image.src = "../logos/white_square.png";
      image.dataset.src = photo.url;
      image.className = "lazy";
      image.alt = photo.name;
      image.decoding = "async";
      if (photo.width && photo.height) image.width = photo.width;
      if (photo.width && photo.height) image.height = photo.height;
      button.append(image);
      button.addEventListener("click", () => openPhoto(index));
      item.append(button);
      grid.append(item);
      if (lazyImageObserver) lazyImageObserver.observe(image);
      else image.src = image.dataset.src;
    });
    if (window.jQuery?.fn?.isotope) {
      window.jQuery(grid).isotope({ itemSelector: ".p-item", percentPosition: true, masonry: { columnWidth: ".grid-sizer" } });
      if (window.jQuery.fn.imagesLoaded) window.jQuery(grid).imagesLoaded().progress(() => window.jQuery(grid).isotope("layout"));
    }
  }

  if (!isValidGallerySlug(slug)) {
    location.replace("../clients/");
    return;
  }
  document.querySelectorAll("[data-gallery-login] [name=slug]").forEach((input) => { input.value = slug; });
  const session = sessionStorage.getItem(tokenKey(slug));
  if (!session) {
    passwordPanel.hidden = false;
    content.hidden = true;
    count.textContent = "Enter the password to open your gallery.";
  } else {
    // Keep the grid visible while adding observed images. IntersectionObserver
    // treats targets in a display:none subtree as intersecting, which would
    // start every full-size image request at once.
    content.hidden = false;
    openGallery(session);
  }

  function openGallery(token) {
    loadError.hidden = true;
    content.hidden = false;
    loadGallery(token).then(() => { passwordPanel.hidden = true; }).catch((error) => {
      content.hidden = true;
      if (error instanceof SessionExpiredError) showSessionExpired();
      else showLoadError(token);
    });
  }

  function showSessionExpired() {
    sessionStorage.removeItem(tokenKey(slug));
    passwordPanel.hidden = false;
    const message = passwordPanel.querySelector("[role=alert]");
    message.textContent = "Your gallery session expired. Enter the password again.";
    message.hidden = false;
  }

  function showLoadError(token) {
    loadError.querySelector("[role=alert]").textContent = "We couldn't load your gallery. Please try again.";
    loadError.querySelector("button").onclick = () => openGallery(token);
    loadError.hidden = false;
  }
})();
