import type { ImageReference, Post, Product, PublishedShop } from "../contracts";
import { postPath, productPath } from "../paths";
import { contactHref } from "./contact";
import { excerpt, html, paragraphs, SafeHtml } from "./html";

export const paths = {
  home: "/",
  pieces: "/products",
  piece: productPath,
  journal: "/posts",
  post: postPath,
  media: (id: string) => `/media/${encodeURIComponent(id)}`,
};

export interface PageContext {
  shop: PublishedShop;
  origin: string;
}

interface Meta {
  title: string;
  description: string;
  path: string;
  type: "website" | "product" | "article";
  image?: ImageReference;
}

export function formatPrice({ amountMinor, currency }: Product["price"]): string {
  try {
    const format = new Intl.NumberFormat("en", { style: "currency", currency });
    const digits = format.resolvedOptions().maximumFractionDigits ?? 2;
    return format.format(amountMinor / 10 ** digits);
  } catch {
    return `${(amountMinor / 100).toFixed(2)} ${currency}`;
  }
}

function photo(image: ImageReference | undefined, fallback: string, eager = false): SafeHtml {
  if (!image) {
    return html`<div class="photo placeholder" aria-hidden="true"><span>${fallback.trim().charAt(0)}</span></div>`;
  }
  return html`<div class="photo"><img src="${paths.media(image.id)}" alt="${image.alt}"
    loading="${eager ? "eager" : "lazy"}" decoding="async"></div>`;
}

function availability(product: Product): SafeHtml {
  return product.availability === "sold"
    ? html`<span class="status sold">Sold</span>`
    : html`<span class="status available">Available</span>`;
}

function contactButton(ctx: PageContext, label: string, product?: Product): SafeHtml {
  const about = product && { title: product.title, url: ctx.origin + paths.piece(product.slug) };
  const href = contactHref(ctx.shop.content.profile.contactUrl, about);
  if (!href) return html``;
  return html`<a class="button" href="${href}" rel="noopener">${label}</a>`;
}

function productTile(product: Product): SafeHtml {
  return html`<li class="tile${product.availability === "sold" ? " is-sold" : ""}">
    <a href="${paths.piece(product.slug)}">
      ${photo(product.photos[0], product.title)}
      <span class="tile-title">${product.title}</span>
      <span class="tile-meta">${formatPrice(product.price)} · ${availability(product)}</span>
    </a>
  </li>`;
}

function productRow(product: Product): SafeHtml {
  return html`<li class="row${product.availability === "sold" ? " is-sold" : ""}">
    <a href="${paths.piece(product.slug)}">
      ${photo(product.photos[0], product.title)}
      <span class="row-text">
        <span class="row-title">${product.title}</span>
        <span class="row-meta">${formatPrice(product.price)} · ${availability(product)}</span>
      </span>
    </a>
  </li>`;
}

function postLink(post: Post): SafeHtml {
  return html`<li><a href="${paths.post(post.slug)}">
    <span class="post-title">${post.title}</span>
    <span class="post-excerpt">${excerpt(post.body, 140)}</span>
  </a></li>`;
}

function postCard(post: Post): SafeHtml {
  return html`<article class="card">
    ${post.photo ? photo(post.photo, post.title) : ""}
    <h3><a href="${paths.post(post.slug)}">${post.title}</a></h3>
    <p>${excerpt(post.body)}</p>
    <a class="more" href="${paths.post(post.slug)}">Continue reading<span aria-hidden="true"> →</span></a>
  </article>`;
}

function emptyPieces(ctx: PageContext): SafeHtml {
  return html`<p class="empty">No pieces are listed yet. Check back soon, or send ${ctx.shop.content.profile.name} a message.</p>`;
}

const emptyJournal = html`<p class="empty">No journal posts yet.</p>`;

function piecesSection(ctx: PageContext): SafeHtml {
  const { products, theme } = ctx.shop.content;
  const gallery = theme.layout === "gallery";
  const list = products.length === 0
    ? emptyPieces(ctx)
    : gallery
      ? html`<ul class="grid">${products.map(productTile)}</ul>`
      : html`<ul class="shelf">${products.map(productRow)}</ul>`;
  return html`<section id="pieces" class="section">
    <h2>${gallery ? "Pieces" : "From the studio"}</h2>
    ${list}
  </section>`;
}

function journalSection(ctx: PageContext): SafeHtml {
  const { posts, theme } = ctx.shop.content;
  const gallery = theme.layout === "gallery";
  const list = posts.length === 0
    ? emptyJournal
    : gallery
      ? html`<ul class="post-list">${posts.map(postLink)}</ul>`
      : html`<div class="cards">${posts.map(postCard)}</div>`;
  return html`<section id="journal" class="section">
    <h2>Journal</h2>
    ${list}
  </section>`;
}

const styles = `
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 var(--body);overflow-wrap:break-word}
.palette-fern{--bg:#f3f0e8;--surface:#fffdf7;--ink:#1f2a1c;--muted:#596151;--accent:#3d5c31;--accent-ink:#fff;--line:#dcd6c6;--sold:#8a3b2a}
.palette-clay{--bg:#f6eee6;--surface:#fffaf4;--ink:#2b1f19;--muted:#6f5a4b;--accent:#94452a;--accent-ink:#fff;--line:#e5d5c6;--sold:#4f4038}
.type-serif{--display:"Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;--body:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
.type-sans{--display:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;--body:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
a{color:inherit}
img{display:block;max-width:100%}
h1,h2,h3{font-family:var(--display);line-height:1.15;margin:0;font-weight:600}
.type-sans h1,.type-sans h2{letter-spacing:-.02em;font-weight:700}
.wrap{max-width:68rem;margin:0 auto;padding:0 16px}
.bar{position:sticky;top:0;z-index:1;background:var(--surface);border-bottom:1px solid var(--line)}
.bar .wrap{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px 16px;padding-top:10px;padding-bottom:10px}
.bar .name{font:600 1.1rem/1.2 var(--display);text-decoration:none}
.bar nav{display:flex;gap:18px}
.bar nav a{color:var(--muted);text-decoration:none;padding:6px 0}
.button{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 22px;border-radius:999px;background:var(--accent);color:var(--accent-ink);font-weight:600;text-decoration:none}
.button:focus-visible,a:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.photo{position:relative;aspect-ratio:4/5;background:var(--line);overflow:hidden;border-radius:12px}
.photo img{width:100%;height:100%;object-fit:cover}
.placeholder{display:flex;align-items:center;justify-content:center;color:var(--muted);font:600 3rem/1 var(--display)}
.status{font-size:.85rem;font-weight:600}
.status.available{color:var(--accent)}
.status.sold{color:var(--sold);text-transform:uppercase;letter-spacing:.06em}
.section{padding:28px 0}
.section>h2{font-size:1.5rem;margin-bottom:16px}
.empty{color:var(--muted);background:var(--surface);border:1px dashed var(--line);border-radius:12px;padding:20px}
ul{list-style:none;margin:0;padding:0}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:20px 12px}
.tile a{display:block;text-decoration:none}
.tile-title{display:block;margin-top:8px;font-weight:600;line-height:1.3}
.tile-meta,.row-meta{display:block;color:var(--muted);font-size:.9rem}
.is-sold .photo img{filter:grayscale(.6);opacity:.8}
.post-list li{border-top:1px solid var(--line)}
.post-list a{display:block;padding:14px 0;text-decoration:none}
.post-title{display:block;font:600 1.15rem/1.3 var(--display)}
.post-excerpt{display:block;color:var(--muted);font-size:.95rem}
.hero .photo{border-radius:0;aspect-ratio:4/3;max-height:70vh;width:100%}
.hero .intro{padding-top:20px;padding-bottom:8px}
.hero h1{font-size:2.1rem}
.hero p{margin:8px 0 16px;color:var(--muted);font-size:1.1rem}
.layout-journal .wrap.main,.layout-journal .page .wrap{max-width:42rem}
.layout-journal .masthead{text-align:center;padding:40px 0 28px;border-bottom:2px solid var(--ink)}
.layout-journal .masthead h1{font-size:2.6rem}
.layout-journal .masthead .lede{font:italic 1.2rem/1.5 var(--display);color:var(--muted);margin:12px auto 20px;max-width:30rem}
.layout-journal .masthead .photo{aspect-ratio:3/2;margin:0 0 24px}
.cards{display:grid;gap:28px}
.card{border-bottom:1px solid var(--line);padding-bottom:24px}
.card .photo{aspect-ratio:16/9;margin-bottom:14px}
.card h3{font-size:1.6rem}
.card h3 a{text-decoration:none}
.card p{margin:8px 0}
.more{font-weight:600;color:var(--accent)}
.shelf li{border-top:1px solid var(--line)}
.shelf a{display:flex;gap:14px;align-items:center;padding:12px 0;text-decoration:none}
.shelf .photo{flex:none;width:72px;aspect-ratio:1;border-radius:8px}
.shelf .placeholder{font-size:1.6rem}
.row-title{display:block;font-weight:600}
.page{padding:20px 0 40px}
.back{display:inline-block;color:var(--muted);margin-bottom:16px}
.gallery-strip{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;margin:0 -16px;padding:0 16px}
.gallery-strip .photo{flex:0 0 86%;scroll-snap-align:center}
.gallery-strip .photo:only-child{flex-basis:100%}
.piece h1{font-size:2rem;margin-top:20px}
.piece .price{font-size:1.3rem;margin:6px 0 4px}
.piece .cta{margin:20px 0}
.piece .cta .button{width:100%}
.piece .note{color:var(--muted);font-size:.95rem}
.post .photo{aspect-ratio:3/2;margin:16px 0}
.post h1{font-size:2.1rem}
.prose{font-size:1.05rem}
.layout-journal .prose{font-family:var(--display);font-size:1.15rem}
.site-footer{border-top:1px solid var(--line);padding:24px 0 40px;color:var(--muted);font-size:.9rem}
.site-footer .wrap{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:center}
.notfound{padding:64px 0;text-align:center}
@media (min-width:720px){
  .grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:28px 20px}
  .hero{display:grid;grid-template-columns:3fr 2fr;align-items:end;gap:32px;max-width:68rem;margin:24px auto 0;padding:0 16px}
  .hero .photo{border-radius:12px}
  .hero .intro{padding:0}
  .piece-layout{display:grid;grid-template-columns:3fr 2fr;gap:32px;align-items:start}
  .piece .gallery-strip{flex-direction:column;overflow:visible;margin:0;padding:0}
  .piece .cta .button{width:auto}
}
`;

function document(ctx: PageContext, meta: Meta, body: SafeHtml): string {
  const { profile, theme } = ctx.shop.content;
  const title = meta.title === profile.name ? profile.name : `${meta.title} · ${profile.name}`;
  const url = ctx.origin + meta.path;
  return `<!doctype html>${html`<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<meta name="description" content="${meta.description}">
<link rel="canonical" href="${url}">
<meta property="og:site_name" content="${profile.name}">
<meta property="og:title" content="${meta.title}">
<meta property="og:description" content="${meta.description}">
<meta property="og:type" content="${meta.type}">
<meta property="og:url" content="${url}">
${meta.image ? html`<meta property="og:image" content="${ctx.origin + paths.media(meta.image.id)}">` : ""}
<style>${new SafeHtml(styles)}</style>
</head>
<body class="layout-${theme.layout} palette-${theme.palette} type-${theme.typography}">
<header class="bar"><div class="wrap">
  <a class="name" href="${paths.home}">${profile.name}</a>
  <nav aria-label="Shop"><a href="${paths.pieces}">Pieces</a><a href="${paths.journal}">Journal</a></nav>
</div></header>
<main>${body}</main>
<footer class="site-footer"><div class="wrap">
  <span>© ${profile.name}</span>
  ${contactButton(ctx, `Message ${profile.name}`)}
</div></footer>
</body>
</html>`}`;
}

export function renderHome(ctx: PageContext): string {
  const { profile, theme } = ctx.shop.content;
  const sections = theme.sections.map((name) => name === "gallery" ? piecesSection(ctx) : journalSection(ctx));
  const meta: Meta = {
    title: profile.name, description: profile.introduction, path: paths.home, type: "website", image: profile.cover,
  };

  if (theme.layout === "gallery") {
    return document(ctx, meta, html`
      <header class="hero">
        ${profile.cover ? photo(profile.cover, profile.name, true) : ""}
        <div class="wrap intro">
          <h1>${profile.name}</h1>
          <p>${profile.introduction}</p>
          ${contactButton(ctx, `Message ${profile.name}`)}
        </div>
      </header>
      <div class="wrap main">${sections}</div>`);
  }

  return document(ctx, meta, html`
    <div class="wrap main">
      <header class="masthead">
        ${profile.cover ? photo(profile.cover, profile.name, true) : ""}
        <h1>${profile.name}</h1>
        <p class="lede">${profile.introduction}</p>
        ${contactButton(ctx, `Message ${profile.name}`)}
      </header>
      ${sections}
    </div>`);
}

export function renderPieces(ctx: PageContext): string {
  const { profile } = ctx.shop.content;
  return document(ctx, {
    title: "Pieces", description: `Pieces by ${profile.name}.`, path: paths.pieces, type: "website",
  }, html`<div class="wrap main">${piecesSection(ctx)}</div>`);
}

export function renderJournal(ctx: PageContext): string {
  const { profile } = ctx.shop.content;
  return document(ctx, {
    title: "Journal", description: `Journal from ${profile.name}.`, path: paths.journal, type: "website",
  }, html`<div class="wrap main">${journalSection(ctx)}</div>`);
}

export function renderPiece(ctx: PageContext, product: Product): string {
  const sold = product.availability === "sold";
  const photos = product.photos.length > 0
    ? product.photos.map((image, index) => photo(image, product.title, index === 0))
    : [photo(undefined, product.title)];
  return document(ctx, {
    title: product.title,
    description: excerpt(product.description, 160) || product.title,
    path: paths.piece(product.slug),
    type: "product",
    image: product.photos[0],
  }, html`<article class="page piece"><div class="wrap">
    <a class="back" href="${paths.pieces}">← All pieces</a>
    <div class="piece-layout">
      <div class="gallery-strip">${photos}</div>
      <div>
        <h1>${product.title}</h1>
        <p class="price">${formatPrice(product.price)}</p>
        <p>${availability(product)}</p>
        <div class="cta">${contactButton(ctx, sold ? "Ask about similar work" : "Ask about this piece", product)}</div>
        ${sold ? html`<p class="note">This piece has found a home.</p>` : ""}
        <div class="prose">${paragraphs(product.description)}</div>
      </div>
    </div>
  </div></article>`);
}

export function renderPost(ctx: PageContext, post: Post): string {
  return document(ctx, {
    title: post.title,
    description: excerpt(post.body, 160) || post.title,
    path: paths.post(post.slug),
    type: "article",
    image: post.photo,
  }, html`<article class="page post"><div class="wrap">
    <a class="back" href="${paths.journal}">← Journal</a>
    <h1>${post.title}</h1>
    ${post.photo ? photo(post.photo, post.title, true) : ""}
    <div class="prose">${paragraphs(post.body)}</div>
  </div></article>`);
}

export function renderShopNotFound(ctx: PageContext): string {
  return document(ctx, {
    title: "Not found", description: "This page is not available.", path: paths.home, type: "website",
  }, html`<div class="wrap notfound">
    <h1>We couldn't find that page</h1>
    <p>It may have moved or is no longer listed.</p>
    <p><a href="${paths.home}">Visit ${ctx.shop.content.profile.name}</a></p>
  </div>`);
}

export function renderUnknownHost(): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Shop not found</title>
<style>body{margin:0;font:17px/1.5 system-ui,sans-serif;background:#f5f3ef;color:#222}main{max-width:32rem;margin:0 auto;padding:64px 16px;text-align:center}</style>
</head><body><main><h1>Shop not found</h1><p>There is no published shop at this address.</p></main></body></html>`;
}
