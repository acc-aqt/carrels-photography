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
  const defaultTitle = title.textContent;
  let photos = [];
  let current = 0;

  function addToken(url, token) {
    const target = new URL(url, api);
    target.searchParams.set("token", token);
    return target.href;
  }

  function downloadUrl(token, kind, photoName) {
    const segments = photoName ? [kind, slug, photoName] : [kind, slug];
    return addToken(`${api}/${segments.map(encodeURIComponent).join("/")}`, token);
  }

  const hasIsotope = () => Boolean(window.jQuery?.fn?.isotope);
  const layOutGrid = () => { if (hasIsotope() && !content.hidden) window.jQuery(grid).isotope("layout"); };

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

  async function fetchGallery(token) {
    const response = await fetch(`${api}/api/gallery/${encodeURIComponent(slug)}`, { headers: { Authorization: `Bearer ${token}` } });
    if (response.status === 401) throw new SessionExpiredError();
    return response;
  }

  async function loadGallery(token) {
    const response = await fetchGallery(token);
    if (!response.ok) throw new Error(`Gallery request failed with status ${response.status}`);
    const data = await response.json();
    title.textContent = data.title;
    photos = data.images.map((photo) => ({
      ...photo,
      url: addToken(photo.url, token),
      gridUrl: addToken(photo.thumb || photo.url, token),
      downloadUrl: downloadUrl(token, "download", photo.name)
    }));
    count.textContent = `${photos.length} photographs`;
    lowResDownload.href = downloadUrl(token, "download-all");
    lowResDownload.hidden = photos.length === 0;
    const offerHighRes = photos.length > 0 && Boolean(data.hasHighResArchive);
    highResDownload.hidden = !offerHighRes;
    if (offerHighRes) highResDownload.href = downloadUrl(token, "download-highres");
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
      image.loading = "lazy";
      image.src = photo.gridUrl;
      image.alt = photo.name;
      image.decoding = "async";
      image.addEventListener("load", layOutGrid);
      image.addEventListener("error", () => checkSession(token));
      if (photo.width && photo.height) image.width = photo.width;
      if (photo.width && photo.height) image.height = photo.height;
      button.append(image);
      button.addEventListener("click", () => openPhoto(index));
      item.append(button);
      grid.append(item);
    });
    if (hasIsotope()) {
      window.jQuery(grid).isotope({ itemSelector: ".p-item", percentPosition: true, masonry: { columnWidth: ".grid-sizer" } });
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
    loadError.querySelector("button").addEventListener("click", () => openGallery(session));
    openGallery(session);
  }

  function openGallery(token) {
    loadError.hidden = true;
    count.hidden = false;
    // Isotope measures the grid when it lays it out, so the grid must be
    // visible first. Laid out while hidden, every photo would collapse to
    // the top and sit near the screen, so all of them would load at once.
    content.hidden = false;
    loadGallery(token).then(() => { passwordPanel.hidden = true; }).catch((error) => {
      content.hidden = true;
      if (error instanceof SessionExpiredError) showSessionExpired();
      else showLoadError();
    });
  }

  // A grid image that fails to load may mean the session expired while the
  // client was scrolling. Only a 401 from the gallery signs them out; one
  // check at a time covers many images failing together.
  let sessionCheck = null;
  let sessionExpired = false;
  function checkSession(token) {
    if (sessionCheck || sessionExpired) return;
    sessionCheck = fetchGallery(token).catch((error) => {
      if (!(error instanceof SessionExpiredError)) return;
      sessionExpired = true;
      content.hidden = true;
      showSessionExpired();
    }).finally(() => { sessionCheck = null; });
  }

  function showSessionExpired() {
    sessionStorage.removeItem(tokenKey(slug));
    if (viewer.open) viewer.close();
    viewer.querySelector(".viewer-download").href = "#";
    document.body.classList.remove("client-gallery-loaded");
    title.textContent = defaultTitle;
    count.textContent = "Enter the password to open your gallery.";
    [lowResDownload, highResDownload].forEach((link) => {
      link.hidden = true;
      link.href = "#";
    });
    passwordPanel.hidden = false;
    const message = passwordPanel.querySelector("[role=alert]");
    message.textContent = "Your gallery session expired. Enter the password again.";
    message.hidden = false;
  }

  function showLoadError() {
    count.hidden = true;
    loadError.querySelector("[role=alert]").textContent = "We couldn't load your gallery. Please try again.";
    loadError.hidden = false;
  }
})();
