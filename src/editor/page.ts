const styles = `
  :root { --bg: #f6f4ef; --surface: #ffffff; --ink: #1f2420; --muted: #5d655f; --line: #dcd8cf; --accent: #3f6b4c;
    --on-accent: #ffffff; --danger: #a3362b; --focus: #1d4ed8; color-scheme: light; }
  * { box-sizing: border-box; }
  html { -webkit-text-size-adjust: 100%; }
  body { margin: 0; background: var(--bg); color: var(--ink); font: 16px/1.45 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
  header.top { position: sticky; top: 0; z-index: 2; background: var(--bg); border-bottom: 1px solid var(--line); }
  .title { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 12px 16px 4px; }
  .title h1 { margin: 0; font-size: 1.15rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .title a { color: var(--accent); font-size: .9rem; white-space: nowrap; }
  nav.tabs { display: flex; overflow-x: auto; padding: 0 8px; }
  nav.tabs button { flex: 1 0 auto; min-height: 44px; padding: 0 14px; border: 0; border-bottom: 3px solid transparent; background: none;
    color: var(--muted); font: inherit; font-weight: 600; }
  nav.tabs button[aria-selected="true"] { color: var(--ink); border-bottom-color: var(--accent); }
  main { max-width: 640px; margin: 0 auto; padding: 16px 16px 140px; }
  h2 { font-size: 1.05rem; margin: 24px 0 8px; }
  label.field { display: block; margin: 0 0 16px; font-weight: 600; }
  label.field span.hint { display: block; font-weight: 400; color: var(--muted); font-size: .9rem; }
  input[type=text], input[type=url], textarea, select { display: block; width: 100%; margin-top: 6px; padding: 12px; border: 1px solid var(--line);
    border-radius: 10px; background: var(--surface); color: var(--ink); font: inherit; }
  textarea { min-height: 120px; resize: vertical; }
  input[aria-invalid=true] { border-color: var(--danger); }
  :focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
  button, .button { display: inline-flex; align-items: center; justify-content: center; min-height: 44px; padding: 0 16px;
    border: 1px solid var(--line); border-radius: 999px; background: var(--surface); color: var(--ink); font: inherit; font-weight: 600;
    text-decoration: none; cursor: pointer; }
  button.primary { background: var(--accent); border-color: var(--accent); color: var(--on-accent); }
  button.danger { color: var(--danger); }
  button:disabled { opacity: .55; cursor: default; }
  .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .card { background: var(--surface); border: 1px solid var(--line); border-radius: 14px; padding: 12px; margin-bottom: 12px; }
  .item { display: grid; grid-template-columns: 64px 1fr; gap: 12px; align-items: center; }
  .thumb { width: 64px; height: 64px; border-radius: 10px; object-fit: cover; background: var(--line); display: block; }
  .item h3 { margin: 0; font-size: 1rem; }
  .meta { color: var(--muted); font-size: .9rem; margin: 2px 0 8px; }
  .badge { display: inline-block; padding: 0 8px; border-radius: 999px; background: var(--line); font-size: .8rem; font-weight: 600; }
  .badge.sold { background: var(--ink); color: var(--bg); }
  .choices { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 16px; }
  .choice { position: relative; display: block; padding: 12px; border: 2px solid var(--line); border-radius: 12px; background: var(--surface); }
  .choice:has(input:checked) { border-color: var(--accent); }
  .choice input { position: absolute; opacity: 0; }
  .choice:has(input:focus-visible) { outline: 3px solid var(--focus); }
  .choice strong { display: block; }
  .choice small { color: var(--muted); }
  .swatch { display: inline-block; width: 18px; height: 18px; border-radius: 50%; margin-right: 4px; vertical-align: -3px; }
  .photos { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; margin-bottom: 12px; }
  .photo img { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 10px; display: block; background: var(--line); }
  .photo input { margin-top: 6px; padding: 8px; font-size: .9rem; }
  .photo .row button { min-height: 36px; padding: 0 10px; font-size: .85rem; }
  .upload { position: relative; overflow: hidden; }
  .upload input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .segmented { display: inline-flex; border: 1px solid var(--line); border-radius: 999px; overflow: hidden; margin-top: 6px; }
  .segmented button { border: 0; border-radius: 0; }
  .segmented button[aria-pressed=true] { background: var(--ink); color: var(--bg); }
  .share { word-break: break-all; font-size: .9rem; }
  .muted { color: var(--muted); }
  footer.actions { position: fixed; left: 0; right: 0; bottom: 0; z-index: 2; background: var(--surface); border-top: 1px solid var(--line);
    padding: 8px 16px calc(8px + env(safe-area-inset-bottom)); }
  footer .status { font-size: .85rem; color: var(--muted); margin-bottom: 6px; min-height: 1.2em; }
  footer .row button, footer .row a { flex: 1; }
  .notice { margin: 0 0 16px; padding: 12px; border-radius: 12px; background: #fff3cd; border: 1px solid #e7d38a; }
  .notice.error { background: #fde8e6; border-color: #efb5ae; }
  .notice.ok { background: #e6f2e8; border-color: #b4d3bb; }
  [hidden] { display: none !important; }
`;

export function editorPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex">
<title>Edit your shop · Maker Sites</title>
<style>${styles}</style>
<script src="/assets/editor.js" defer></script>
</head>
<body>
<header class="top">
  <div class="title"><h1 id="shop-name">Loading…</h1><a id="view-shop" hidden target="_blank" rel="noopener">View shop</a></div>
  <nav class="tabs" role="tablist" aria-label="Editor sections">
    <button role="tab" data-tab="profile" aria-selected="true">Profile</button>
    <button role="tab" data-tab="look" aria-selected="false">Look</button>
    <button role="tab" data-tab="pieces" aria-selected="false">Pieces</button>
    <button role="tab" data-tab="posts" aria-selected="false">Posts</button>
  </nav>
</header>
<main>
  <div id="notice" role="alert" hidden></div>
  <div id="panel" role="tabpanel"></div>
</main>
<footer class="actions">
  <div class="status" id="status" aria-live="polite"></div>
  <div class="row">
    <button id="save" type="button">Save draft</button>
    <button id="preview" type="button">Preview</button>
    <button id="publish" type="button" class="primary">Publish</button>
  </div>
</footer>
</body>
</html>`;
}

export function signedOutPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Sign in · Maker Sites</title>
<style>${styles}</style>
</head>
<body><main><h1>Sign in to edit your shop</h1><p><a class="button primary" href="/">Go to sign in</a></p></main></body>
</html>`;
}

export const editorScript = String.raw`(function () {
  "use strict";
  var siteId = location.pathname.split("/")[2];
  var base = "/sites/" + siteId;
  var state = null;
  var dirty = false;
  var busy = false;
  var tab = "profile";
  var editing = null;
  var panel = document.getElementById("panel");
  var notice = document.getElementById("notice");
  var currencies = ["USD", "CAD", "EUR", "GBP", "AUD", "NZD"];
  var sectionLabels = { gallery: "Pieces", journal: "Journal" };

  function h(tag, props, children) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (key) {
      var value = props[key];
      if (value === undefined || value === null || value === false) return;
      if (key.slice(0, 2) === "on") el.addEventListener(key.slice(2), value);
      else if (key === "class") el.className = value;
      else if (key === "value" || key === "checked") el[key] = value;
      else el.setAttribute(key, value === true ? "" : String(value));
    });
    [].concat(children === undefined ? [] : children).forEach(function (child) {
      if (child === null || child === undefined || child === false) return;
      el.append(child instanceof Node ? child : String(child));
    });
    return el;
  }

  function showNotice(message, kind, action) {
    notice.replaceChildren(h("span", {}, message));
    if (action) notice.append(" ", action);
    notice.className = "notice" + (kind ? " " + kind : "");
    notice.hidden = false;
    notice.scrollIntoView({ block: "nearest" });
  }

  function clearNotice() { notice.hidden = true; }

  function changed() {
    dirty = true;
    updateChrome();
  }

  function money(amountMinor, currency) {
    try {
      return new Intl.NumberFormat(undefined, { style: "currency", currency: currency }).format(amountMinor / 100);
    } catch (error) {
      return (amountMinor / 100).toFixed(2) + " " + currency;
    }
  }

  function liveEntry(kind, slug) {
    if (!state.published || !slug) return null;
    return state.published[kind].find(function (entry) { return entry.slug === slug; }) || null;
  }

  function isLive(kind, slug) { return liveEntry(kind, slug) !== null; }

  function shareLink(kind, slug) {
    var entry = liveEntry(kind, slug);
    return entry && entry.url;
  }

  function imageUrl(id) { return base + "/media/" + encodeURIComponent(id); }

  function field(label, input, hint) {
    return h("label", { class: "field" }, [label, hint ? h("span", { class: "hint" }, hint) : null, input]);
  }

  function textInput(value, onInput, attrs) {
    var props = Object.assign({ type: "text", value: value || "", oninput: function (event) { onInput(event.target.value); changed(); } }, attrs || {});
    return h("input", props);
  }

  function textArea(value, onInput, attrs) {
    return h("textarea", Object.assign({ value: value || "", oninput: function (event) { onInput(event.target.value); changed(); } }, attrs || {}));
  }

  function choiceGroup(name, current, options, onPick) {
    return h("div", { class: "choices", role: "radiogroup" }, options.map(function (option) {
      return h("label", { class: "choice" }, [
        h("input", { type: "radio", name: name, value: option.value, checked: current === option.value,
          onchange: function () { onPick(option.value); changed(); render(); } }),
        h("strong", {}, [option.swatch ? h("span", { class: "swatch", style: "background:" + option.swatch }) : null, option.label]),
        option.detail ? h("small", {}, option.detail) : null,
      ]);
    }));
  }

  function shrink(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var img = new Image();
      img.onload = function () {
        var attempts = [[1600, 0.82], [1280, 0.75], [1024, 0.68]];
        var next = function (index) {
          var edge = attempts[index][0];
          var scale = Math.min(1, edge / Math.max(img.naturalWidth, img.naturalHeight));
          var canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(function (blob) {
            if (!blob) { URL.revokeObjectURL(url); reject(new Error("Couldn't read that photo")); return; }
            if (blob.size <= state.media.imageBytes || index === attempts.length - 1) { URL.revokeObjectURL(url); resolve(blob); return; }
            next(index + 1);
          }, "image/jpeg", attempts[index][1]);
        };
        next(0);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error("Couldn't read that photo. Try a JPEG or PNG.")); };
      img.src = url;
    });
  }

  async function uploadFiles(files, onEach) {
    if (!files || !files.length) return;
    busy = true;
    updateChrome("Uploading " + files.length + (files.length === 1 ? " photo…" : " photos…"));
    try {
      for (var i = 0; i < files.length; i += 1) {
        var blob = await shrink(files[i]);
        var response = await fetch(base + "/api/media", { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
        var body = await response.json().catch(function () { return {}; });
        if (!response.ok) throw new Error(body.error || "Upload failed");
        state.media.usedBytes += body.bytes;
        onEach({ id: body.id, alt: "" });
        changed();
      }
      clearNotice();
    } catch (error) {
      showNotice(error.message, "error");
    } finally {
      busy = false;
      render();
    }
  }

  function uploadButton(label, multiple, onEach) {
    return h("label", { class: "button upload" }, [label, h("input", {
      type: "file", accept: "image/*", multiple: multiple,
      onchange: function (event) { uploadFiles(Array.prototype.slice.call(event.target.files), onEach); event.target.value = ""; },
    })]);
  }

  function photoTile(photo, actions) {
    return h("div", { class: "photo" }, [
      h("img", { src: imageUrl(photo.id), alt: photo.alt || "" }),
      h("input", { type: "text", value: photo.alt || "", placeholder: "Describe the photo", "aria-label": "Photo description",
        oninput: function (event) { photo.alt = event.target.value; changed(); } }),
      h("div", { class: "row" }, actions),
    ]);
  }

  function renderProfile() {
    var profile = state.content.profile;
    var contact = profile.contactUrl.replace(/^mailto:([a-z0-9._+'-]+@[a-z0-9.-]+)$/i, "$1");
    return [
      field("Shop name", textInput(profile.name, function (v) { profile.name = v; document.getElementById("shop-name").textContent = v || "Your shop"; },
        { maxlength: 80, autocomplete: "organization" })),
      field("Introduction", textArea(profile.introduction, function (v) { profile.introduction = v; }, { maxlength: 500, rows: 4 }),
        "A sentence or two about what you make."),
      field("Email or contact link", textInput(contact, function (v) { profile.contactUrl = v; },
        { inputmode: "email", autocapitalize: "none", spellcheck: "false", placeholder: "you@example.com or https://instagram.com/yourshop", maxlength: 500 }),
        "Buyers tap “Ask about this piece” to reach you here."),
      h("h2", {}, "Cover photo"),
      profile.cover
        ? h("div", { class: "photos" }, photoTile(profile.cover, [
          h("button", { type: "button", class: "danger", onclick: function () { delete profile.cover; changed(); render(); } }, "Remove"),
        ]))
        : h("p", { class: "muted" }, "No cover photo yet."),
      uploadButton(profile.cover ? "Replace cover photo" : "Add cover photo", false, function (ref) { profile.cover = ref; }),
      h("p", { class: "muted" }, "Photo storage: " + Math.round(state.media.usedBytes / 1024 / 1024 * 10) / 10 + " of "
        + Math.round(state.media.siteBytes / 1024 / 1024) + " MB used."),
    ];
  }

  function renderLook() {
    var theme = state.content.theme;
    var all = theme.sections.concat(["gallery", "journal"].filter(function (s) { return theme.sections.indexOf(s) < 0; }));
    return [
      h("h2", {}, "Layout"),
      choiceGroup("layout", theme.layout, [
        { value: "gallery", label: "Gallery", detail: "Photo-led grid of your pieces" },
        { value: "journal", label: "Journal", detail: "Story-led, with room for posts" },
      ], function (v) { theme.layout = v; }),
      h("p", { class: "muted" }, "Switching layouts keeps all your pieces and posts."),
      h("h2", {}, "Colors"),
      choiceGroup("palette", theme.palette, [
        { value: "fern", label: "Fern", detail: "Moss and linen", swatch: "#4f6f52" },
        { value: "clay", label: "Clay", detail: "Terracotta and oat", swatch: "#a4553a" },
      ], function (v) { theme.palette = v; }),
      h("h2", {}, "Type"),
      choiceGroup("typography", theme.typography, [
        { value: "serif", label: "Serif", detail: "Classic and warm" },
        { value: "sans", label: "Sans", detail: "Clean and modern" },
      ], function (v) { theme.typography = v; }),
      h("h2", {}, "Section order"),
      all.map(function (section) {
        var index = theme.sections.indexOf(section);
        var shown = index >= 0;
        var move = function (delta) {
          var target = index + delta;
          theme.sections.splice(index, 1);
          theme.sections.splice(target, 0, section);
          changed(); render();
        };
        return h("div", { class: "card row" }, [
          h("strong", { style: "flex:1" }, sectionLabels[section] + (shown ? "" : " (hidden)")),
          shown ? h("button", { type: "button", "aria-label": "Move " + sectionLabels[section] + " up", disabled: index === 0,
            onclick: function () { move(-1); } }, "↑") : null,
          shown ? h("button", { type: "button", "aria-label": "Move " + sectionLabels[section] + " down",
            disabled: index === theme.sections.length - 1, onclick: function () { move(1); } }, "↓") : null,
          h("button", { type: "button", disabled: shown && theme.sections.length === 1, onclick: function () {
            if (shown) theme.sections.splice(index, 1); else theme.sections.push(section);
            changed(); render();
          } }, shown ? "Hide" : "Show"),
        ]);
      }),
    ];
  }

  function linkBlock(link) {
    if (!link) return h("p", { class: "muted" }, "The shareable link appears after you publish.");
    return h("p", { class: "share" }, ["Link: ", h("a", { href: link, target: "_blank", rel: "noopener" }, link), " ",
      navigator.clipboard ? h("button", { type: "button", onclick: function () { navigator.clipboard.writeText(link); updateChrome("Link copied"); } }, "Copy") : null]);
  }

  function priceInput(product) {
    var input = h("input", {
      type: "text", inputmode: "decimal", value: (product.price.amountMinor / 100).toFixed(2), "aria-label": "Price",
      oninput: function (event) {
        var raw = event.target.value.trim().replace(/,/g, "");
        var ok = /^\d+(\.\d{0,2})?$/.test(raw);
        event.target.setAttribute("aria-invalid", ok ? "false" : "true");
        if (ok) { product.price.amountMinor = Math.round(parseFloat(raw) * 100); changed(); }
      },
    });
    var options = currencies.indexOf(product.price.currency) < 0 ? [product.price.currency].concat(currencies) : currencies;
    var select = h("select", { "aria-label": "Currency", onchange: function (event) { product.price.currency = event.target.value; changed(); } },
      options.map(function (code) { return h("option", { value: code, selected: code === product.price.currency }, code); }));
    return h("label", { class: "field" }, ["Price", h("div", { class: "row", style: "flex-wrap:nowrap" }, [input, select])]);
  }

  function availabilityToggle(product) {
    return h("div", { class: "field" }, [h("strong", {}, "Availability"), h("br"), h("div", { class: "segmented", role: "group", "aria-label": "Availability" },
      [["available", "Available"], ["sold", "Sold"]].map(function (pair) {
        return h("button", { type: "button", "aria-pressed": product.availability === pair[0] ? "true" : "false",
          onclick: function () { product.availability = pair[0]; changed(); render(); } }, pair[1]);
      }))]);
  }

  function renderProductEditor(product, index) {
    var photos = product.photos;
    return [
      h("p", {}, h("button", { type: "button", onclick: function () { editing = null; render(); } }, "← All pieces")),
      h("h2", {}, "Photos"),
      photos.length ? h("div", { class: "photos" }, photos.map(function (photo, n) {
        return photoTile(photo, [
          n > 0 ? h("button", { type: "button", onclick: function () { photos.splice(n, 1); photos.unshift(photo); changed(); render(); } }, "Make first") : null,
          h("button", { type: "button", class: "danger", onclick: function () { photos.splice(n, 1); changed(); render(); } }, "Remove"),
        ]);
      })) : h("p", { class: "muted" }, "Add at least one photo so buyers can see the piece."),
      photos.length < 8 ? uploadButton(photos.length ? "Add more photos" : "Add photos", true, function (ref) { if (photos.length < 8) photos.push(ref); }) : null,
      h("h2", {}, "Details"),
      field("Title", textInput(product.title, function (v) { product.title = v; }, { maxlength: 120 })),
      field("Description", textArea(product.description, function (v) { product.description = v; }, { maxlength: 2000 })),
      priceInput(product),
      availabilityToggle(product),
      linkBlock(shareLink("products", product.slug)),
      h("p", {}, h("button", { type: "button", class: "danger", onclick: function () {
        if (!confirm("Delete this piece from your draft?")) return;
        state.content.products.splice(index, 1); editing = null; changed(); render();
      } }, "Delete piece")),
    ];
  }

  function renderPieces() {
    var products = state.content.products;
    if (editing && editing.kind === "product" && products[editing.index]) return renderProductEditor(products[editing.index], editing.index);
    return [
      h("p", {}, h("button", { type: "button", class: "primary", onclick: function () {
        products.unshift({ slug: "", title: "", description: "", price: { amountMinor: 0, currency: "USD" }, availability: "available", photos: [] });
        editing = { kind: "product", index: 0 }; changed(); render();
      } }, "+ Add a piece")),
      products.length ? null : h("p", { class: "muted" }, "No pieces yet."),
      products.map(function (product, index) {
        var sold = product.availability === "sold";
        return h("div", { class: "card item" }, [
          product.photos[0] ? h("img", { class: "thumb", src: imageUrl(product.photos[0].id), alt: "" }) : h("div", { class: "thumb" }),
          h("div", {}, [
            h("h3", {}, product.title || "Untitled piece"),
            h("p", { class: "meta" }, [money(product.price.amountMinor, product.price.currency), " ",
              h("span", { class: "badge" + (sold ? " sold" : "") }, sold ? "Sold" : "Available"),
              isLive("products", product.slug) ? " · live" : " · not published yet"]),
            h("div", { class: "row" }, [
              h("button", { type: "button", onclick: function () { editing = { kind: "product", index: index }; render(); window.scrollTo(0, 0); } }, "Edit"),
              h("button", { type: "button", onclick: function () { product.availability = sold ? "available" : "sold"; changed(); render(); } },
                sold ? "Mark available" : "Mark sold"),
            ]),
          ]),
        ]);
      }),
    ];
  }

  function renderPostEditor(post, index) {
    return [
      h("p", {}, h("button", { type: "button", onclick: function () { editing = null; render(); } }, "← All posts")),
      field("Title", textInput(post.title, function (v) { post.title = v; }, { maxlength: 120 })),
      field("Text", textArea(post.body, function (v) { post.body = v; }, { maxlength: 10000, rows: 10 })),
      h("h2", {}, "Photo (optional)"),
      post.photo ? h("div", { class: "photos" }, photoTile(post.photo, [
        h("button", { type: "button", class: "danger", onclick: function () { delete post.photo; changed(); render(); } }, "Remove"),
      ])) : null,
      uploadButton(post.photo ? "Replace photo" : "Add photo", false, function (ref) { post.photo = ref; }),
      linkBlock(shareLink("posts", post.slug)),
      h("p", {}, h("button", { type: "button", class: "danger", onclick: function () {
        if (!confirm("Delete this post from your draft?")) return;
        state.content.posts.splice(index, 1); editing = null; changed(); render();
      } }, "Delete post")),
    ];
  }

  function renderPosts() {
    var posts = state.content.posts;
    if (editing && editing.kind === "post" && posts[editing.index]) return renderPostEditor(posts[editing.index], editing.index);
    return [
      h("p", {}, h("button", { type: "button", class: "primary", onclick: function () {
        posts.unshift({ slug: "", title: "", body: "" });
        editing = { kind: "post", index: 0 }; changed(); render();
      } }, "+ Write a post")),
      posts.length ? null : h("p", { class: "muted" }, "No posts yet."),
      posts.map(function (post, index) {
        return h("div", { class: "card item" }, [
          post.photo ? h("img", { class: "thumb", src: imageUrl(post.photo.id), alt: "" }) : h("div", { class: "thumb" }),
          h("div", {}, [
            h("h3", {}, post.title || "Untitled post"),
            h("p", { class: "meta" }, isLive("posts", post.slug) ? "Live" : "Not published yet"),
            h("button", { type: "button", onclick: function () { editing = { kind: "post", index: index }; render(); window.scrollTo(0, 0); } }, "Edit"),
          ]),
        ]);
      }),
    ];
  }

  function render() {
    if (!state) return;
    document.querySelectorAll("nav.tabs button").forEach(function (button) {
      button.setAttribute("aria-selected", button.dataset.tab === tab ? "true" : "false");
    });
    var views = { profile: renderProfile, look: renderLook, pieces: renderPieces, posts: renderPosts };
    panel.replaceChildren.apply(panel, [].concat(views[tab]()).flat().filter(Boolean));
    document.getElementById("shop-name").textContent = state.content.profile.name || "Your shop";
    updateChrome();
  }

  function updateChrome(message) {
    var status = document.getElementById("status");
    var published = state && state.published;
    var view = document.getElementById("view-shop");
    if (state && state.shop.url && published) { view.href = state.shop.url + "/"; view.hidden = false; } else { view.hidden = true; }
    if (message) status.textContent = message;
    else if (!state) status.textContent = "Loading…";
    else if (dirty) status.textContent = "Unsaved changes";
    else if (!published) status.textContent = "Draft saved · not published yet";
    else if (published.revision !== state.revision) status.textContent = "Draft saved · buyers still see the last published version";
    else status.textContent = "Published · buyers see this version";
    ["save", "preview", "publish"].forEach(function (id) { document.getElementById(id).disabled = busy || !state; });
  }

  async function save() {
    busy = true;
    updateChrome("Saving…");
    try {
      var response = await fetch(base + "/api/draft", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ revision: state.revision, content: state.content }),
      });
      var body = await response.json().catch(function () { return {}; });
      if (response.ok) {
        state.revision = body.revision;
        state.content = body.content;
        dirty = false;
        clearNotice();
        return true;
      }
      if (response.status === 409) {
        showNotice(body.error, "error", h("button", { type: "button", onclick: function () { dirty = false; location.reload(); } }, "Reload"));
      } else if (response.status === 401) {
        showNotice("Your session ended. Sign in again, then reload this page.", "error");
      } else {
        showNotice(body.error || "Couldn't save your draft", "error");
      }
      return false;
    } catch (error) {
      showNotice("Couldn't reach the server. Check your connection and try again.", "error");
      return false;
    } finally {
      busy = false;
      render();
    }
  }

  async function publish() {
    if ((dirty || state.revision === null) && !(await save())) return;
    busy = true;
    updateChrome("Publishing…");
    try {
      var response = await fetch(base + "/api/publish", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ revision: state.revision }),
      });
      var body = await response.json().catch(function () { return {}; });
      if (!response.ok) {
        showNotice(body.error || "Couldn't publish", "error");
        return;
      }
      await refreshPublished();
      showNotice("Published. Buyers now see your latest changes.", "ok");
    } catch (error) {
      showNotice("Couldn't reach the server. Check your connection and try again.", "error");
    } finally {
      busy = false;
      render();
    }
  }

  async function preview() {
    if ((dirty || state.revision === null) && !(await save())) return;
    location.href = base + "/preview";
  }

  async function refreshPublished() {
    var response = await fetch(base + "/api/draft");
    if (!response.ok) return;
    var data = await response.json();
    state.published = data.published;
    state.shop = data.shop;
  }

  async function load() {
    var response = await fetch(base + "/api/draft");
    if (!response.ok) {
      var body = await response.json().catch(function () { return {}; });
      document.getElementById("shop-name").textContent = "Maker Sites";
      showNotice(body.error || "Couldn't load your shop", "error");
      return;
    }
    var data = await response.json();
    state = { revision: data.draft.revision, content: data.draft.content, published: data.published, shop: data.shop, media: data.media };
    render();
  }

  document.querySelectorAll("nav.tabs button").forEach(function (button) {
    button.addEventListener("click", function () { tab = button.dataset.tab; editing = null; render(); window.scrollTo(0, 0); });
  });
  document.getElementById("save").addEventListener("click", function () { save(); });
  document.getElementById("preview").addEventListener("click", function () { preview(); });
  document.getElementById("publish").addEventListener("click", function () { publish(); });
  window.addEventListener("beforeunload", function (event) { if (dirty) { event.preventDefault(); event.returnValue = ""; } });
  updateChrome();
  load();
})();
`;
