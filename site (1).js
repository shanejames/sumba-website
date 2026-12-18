/* ============================================================================
   SUMBA site.js  —  Avolv Website Management feed reader
   ----------------------------------------------------------------------------
   Pulls this tenant's published website content from Avolv and renders it:
     - reorders / hides the built-in sections (data-avolv-section)
     - fills the Content, Videos, and Articles zones with published blocks
     - builds extra Pages into the nav and shows them at clean paths (/catering)
     - adds a Share link to article blocks (opens the OG-tagged share page)

   Pages use real paths via the History API, with a hash fallback. For a deep
   link or a refresh on a page path (e.g. /catering) to work, the static host
   needs a single rewrite rule sending unknown paths to index.html (on Render:
   Redirects/Rewrites, Source /*, Destination /index.html, Action Rewrite). In-site
   navigation works without it.

   Fail-safe: if the feed is unreachable or empty, the page renders as authored.

   Feed contract:  GET {CONTENT_ENDPOINT}/{SITE_SLUG}/content
   ============================================================================ */
(function () {
  var C = window.SUMBA || {};
  var base = (C.CONTENT_ENDPOINT || "").replace(/\/$/, "");
  var slug = C.SITE_SLUG;
  if (!base || !slug) return;

  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };

  function blockHtml(b) {
    var t = b.type || "content";
    var cta = b.ctaHref
      ? '<a class="ablk-cta" href="' + esc(b.ctaHref) + '" target="_blank" rel="noopener">' +
        esc(b.ctaLabel || "Learn more") + "</a>"
      : "";
    var share = b.shareUrl
      ? '<a class="ablk-share" href="' + esc(b.shareUrl) + '" target="_blank" rel="noopener">Share</a>'
      : "";
    if (t === "video" && b.videoUrl) {
      return (
        '<figure class="ablk ablk-video">' +
        '<video controls preload="metadata" playsinline' +
        (b.posterUrl ? ' poster="' + esc(b.posterUrl) + '"' : "") +
        ' src="' + esc(b.videoUrl) + '"></video>' +
        (b.title || b.body ? '<figcaption>' + (b.title ? "<strong>" + esc(b.title) + "</strong> " : "") + esc(b.body || "") + "</figcaption>" : "") +
        "</figure>"
      );
    }
    if (t === "image" && b.imageUrl) {
      return (
        '<figure class="ablk ablk-image">' +
        '<img src="' + esc(b.imageUrl) + '" alt="' + esc(b.imageAlt || b.title || "") + '">' +
        (b.title ? "<figcaption>" + esc(b.title) + "</figcaption>" : "") +
        "</figure>"
      );
    }
    if (t === "story") {
      return (
        '<blockquote class="ablk ablk-story">' +
        (b.body ? "<p>" + esc(b.body) + "</p>" : "") +
        (b.title ? "<cite>" + esc(b.title) + "</cite>" : "") +
        "</blockquote>"
      );
    }
    return (
      '<article class="ablk ablk-article">' +
      (b.headline ? "<h3>" + esc(b.headline) + "</h3>" : b.title ? "<h3>" + esc(b.title) + "</h3>" : "") +
      (b.body ? "<p>" + esc(b.body) + "</p>" : "") +
      '<div class="ablk-actions">' + cta + share + "</div>" +
      "</article>"
    );
  }

  function renderZone(id, rows) {
    var zone = document.getElementById(id);
    if (!zone) return;
    var holder = zone.querySelector("[data-avolv-items]") || zone;
    if (!rows || !rows.length) { zone.hidden = true; return; }
    holder.innerHTML = rows
      .slice()
      .sort(function (a, b) { return (a.sortOrder || 0) - (b.sortOrder || 0); })
      .map(blockHtml)
      .join("");
    zone.hidden = false;
  }

  // Published dish photos belong in the Gallery, not the content strip at the top
  // of the page. They show first, and each one pushes out a stock photo, so as the
  // kitchen adds its own dishes the placeholders disappear. Once there are at least
  // as many published dishes as stock photos, no stock photos remain.
  function imgsFrom(nodeList) {
    return Array.prototype.slice.call(nodeList).map(function (im) {
      return { src: im.getAttribute("src"), alt: im.getAttribute("alt") || "" };
    });
  }
  function fillGallery(rows) {
    if (!rows || !rows.length) return;
    var pub = rows
      .slice()
      .sort(function (a, b) { return (b.sortOrder || 0) - (a.sortOrder || 0); })
      .map(function (b) { return { src: b.imageUrl, alt: b.imageAlt || b.title || "" }; });

    // Grid: published first, then only the stock photos still needed to round it out.
    var grid = document.querySelector("#gallery .gal-grid");
    if (grid) {
      var keepGrid = imgsFrom(grid.querySelectorAll("img")).slice(pub.length);
      grid.innerHTML = pub.concat(keepGrid)
        .map(function (x) { return '<img src="' + esc(x.src) + '" alt="' + esc(x.alt) + '">'; })
        .join("");
    }

    // Slider: same rule, then re-init the carousel for the new slide set.
    var slides = document.getElementById("slides");
    if (slides) {
      var keepSlide = imgsFrom(slides.querySelectorAll(".slide img")).slice(pub.length);
      slides.innerHTML = pub.concat(keepSlide)
        .map(function (x) { return '<div class="slide"><img src="' + esc(x.src) + '" alt="' + esc(x.alt) + '"></div>'; })
        .join("");
      if (window.SUMBA && typeof window.SUMBA.setupGallery === "function") window.SUMBA.setupGallery();
    }
  }

  function applyHomeLayout(rows) {
    if (!rows || !rows.length) return;
    var main = document.getElementById("avolv-main");
    if (!main) return;
    var natives = rows.filter(function (r) { return r.kind === "native"; });
    var contentRows = rows.filter(function (r) { return r.kind === "content"; });
    var order = [];
    natives.forEach(function (r) {
      var el = main.querySelector('[data-avolv-section="' + r.nativeKey + '"]');
      if (!el) return;
      el.style.display = r.hidden ? "none" : "";
      if (!r.hidden) order.push(el);
    });
    order.forEach(function (el) { main.appendChild(el); });
    // Split published content: image blocks (dish photos) go to the Gallery grid,
    // everything else (stories, articles, video content) stays in the content zone.
    var imageRows = contentRows.filter(function (r) { return r.type === "image" && r.imageUrl; });
    var otherRows = contentRows.filter(function (r) { return !(r.type === "image" && r.imageUrl); });
    fillGallery(imageRows);
    if (otherRows.length) renderZone("avolv-content", otherRows);
  }

  // ── routing: pages at real paths, hash only for section scroll ─────────────
  function currentSlug() {
    var p = (location.pathname || "/").replace(/^\/+|\/+$/g, "");
    return p || "home";
  }
  function navigate(pageSlug, push) {
    if (push) { try { history.pushState({ slug: pageSlug }, "", pageSlug === "home" ? "/" : "/" + pageSlug); } catch (e) { /* sandboxed or file:// */ } }
    showPage(pageSlug);
  }
  function showPage(pageSlug) {
    var layout = window.__avolvLayout || {};
    var home = document.getElementById("avolv-home");
    var pageView = document.getElementById("avolv-page");
    if (!home || !pageView) return;
    if (!pageSlug || pageSlug === "home" || !layout[pageSlug]) {
      pageView.hidden = true; pageView.innerHTML = ""; home.hidden = false; return;
    }
    var rows = layout[pageSlug].filter(function (r) { return r.kind === "content"; });
    pageView.innerHTML = '<div class="wrap avolv-page-wrap">' + rows.map(blockHtml).join("") + "</div>";
    home.hidden = true; pageView.hidden = false; window.scrollTo(0, 0);
  }

  function buildPagesNav(pages) {
    var nav = document.getElementById("navlinks");
    // a section link (#services) from a page view should return home first
    (nav || document).querySelectorAll('a[href^="#"]').forEach(function (a) {
      a.addEventListener("click", function () { if (currentSlug() !== "home") navigate("home", true); });
    });
    var extra = (pages || []).filter(function (p) { return !p.isHome; });
    if (!extra.length) return;
    var anchor = nav ? nav.querySelector('[href="#about"]') : null;
    extra.sort(function (a, b) { return (a.order || 0) - (b.order || 0); }).forEach(function (p) {
      var a = document.createElement("a");
      a.href = "/" + p.slug;
      a.textContent = p.label;
      a.addEventListener("click", function (e) {
        e.preventDefault();
        if (nav) nav.classList.remove("open");
        navigate(p.slug, true);
      });
      if (nav && anchor) nav.insertBefore(a, anchor); else if (nav) nav.appendChild(a);
    });
  }

  fetch(base + "/" + encodeURIComponent(slug) + "/content", { headers: { Accept: "application/json" } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (data) {
      if (!data) return;
      var layout = data.layout || {};
      window.__avolvLayout = layout;
      applyHomeLayout(layout.home);
      renderZone("avolv-videos", (data.zones && data.zones.videos) || []);
      renderZone("avolv-articles", (data.zones && data.zones.articles) || []);
      buildPagesNav(data.pages);
      window.addEventListener("popstate", function () { showPage(currentSlug()); });
      showPage(currentSlug());
    })
    .catch(function () { /* site renders as authored */ });
})();
