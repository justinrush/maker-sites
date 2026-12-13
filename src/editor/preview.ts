import type { ImageReference, Post, Product, ShopContent } from "../contracts";
import { escapeHtml as e, formatPrice, palettes, typefaces } from "./html";

export interface PreviewOptions {
  imageUrl(imageId: string): string;
  editUrl: string;
}

function picture(ref: ImageReference | undefined, options: PreviewOptions, className: string): string {
  if (!ref) return "";
  return `<img class="${className}" src="${e(options.imageUrl(ref.id))}" alt="${e(ref.alt)}" loading="lazy">`;
}

function paragraphs(body: string): string {
  return body.split(/\n{2,}/).filter((part) => part.trim()).map((part) => `<p>${e(part).replace(/\n/g, "<br>")}</p>`).join("");
}

function productCard(product: Product, content: ShopContent, options: PreviewOptions): string {
  const sold = product.availability === "sold";
  const ask = content.profile.contactUrl && !sold
    ? `<a class="ask" href="${e(content.profile.contactUrl)}" rel="noopener">Ask about this piece</a>`
    : "";
  return `<article class="piece" id="piece-${e(product.slug)}">
    ${picture(product.photos[0], options, "piece-photo")}
    <div class="piece-text">
      <h3>${e(product.title)}</h3>
      <p class="price">${e(formatPrice(product.price))}${sold ? ' <span class="sold">Sold</span>' : ""}</p>
      ${paragraphs(product.description)}
      ${product.photos.slice(1).map((photo) => picture(photo, options, "extra-photo")).join("")}
      ${ask}
    </div>
  </article>`;
}

function postEntry(post: Post, options: PreviewOptions): string {
  return `<article class="post" id="post-${e(post.slug)}">
    ${picture(post.photo, options, "post-photo")}
    <h3>${e(post.title)}</h3>
    ${paragraphs(post.body)}
  </article>`;
}

export function renderPreview(content: ShopContent, options: PreviewOptions): string {
  const colors = palettes[content.theme.palette];
  const sections = content.theme.sections.map((section) => {
    if (section === "gallery") {
      const body = content.products.length
        ? content.products.map((product) => productCard(product, content, options)).join("")
        : '<p class="empty">No pieces yet.</p>';
      return `<section class="gallery"><h2>Pieces</h2><div class="pieces">${body}</div></section>`;
    }
    const body = content.posts.length
      ? content.posts.map((post) => postEntry(post, options)).join("")
      : '<p class="empty">No posts yet.</p>';
    return `<section class="journal"><h2>Journal</h2>${body}</section>`;
  }).join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>Preview · ${e(content.profile.name)}</title>
<style>
  :root { --bg: ${colors.background}; --surface: ${colors.surface}; --ink: ${colors.ink}; --muted: ${colors.muted};
    --accent: ${colors.accent}; --on-accent: ${colors.onAccent}; }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--bg); color: var(--ink); font-family: ${typefaces[content.theme.typography]};
    line-height: 1.5; }
  .banner { position: sticky; top: 0; z-index: 1; display: flex; gap: 12px; align-items: center; justify-content: space-between;
    padding: 10px 16px; background: #1f1f1f; color: #fff; font: 14px/1.3 system-ui, sans-serif; }
  .banner a { color: #fff; font-weight: 600; }
  header { padding: 0 0 24px; }
  .cover { display: block; width: 100%; max-height: 56vh; object-fit: cover; }
  .intro { max-width: 720px; margin: 0 auto; padding: 24px 16px 0; }
  h1 { margin: 0 0 8px; font-size: 2rem; line-height: 1.15; }
  h2 { font-size: 1.25rem; margin: 0 0 16px; }
  h3 { margin: 0 0 4px; font-size: 1.1rem; }
  main { max-width: 960px; margin: 0 auto; padding: 0 16px 48px; }
  section { margin: 32px 0; }
  img { max-width: 100%; border-radius: 6px; }
  .pieces { display: grid; gap: 16px; }
  .piece, .post { background: var(--surface); border-radius: 10px; padding: 12px; }
  .piece-photo, .post-photo { display: block; width: 100%; aspect-ratio: 4 / 3; object-fit: cover; margin-bottom: 8px; }
  .extra-photo { width: 30%; aspect-ratio: 1; object-fit: cover; margin: 4px 4px 0 0; }
  .price { color: var(--muted); margin: 0 0 8px; }
  .sold { display: inline-block; margin-left: 6px; padding: 0 8px; border-radius: 999px; background: var(--ink); color: var(--bg);
    font-size: .8rem; }
  .ask { display: inline-block; margin-top: 8px; padding: 10px 16px; border-radius: 999px; background: var(--accent);
    color: var(--on-accent); text-decoration: none; font-weight: 600; }
  .journal .post { margin-bottom: 16px; }
  .empty { color: var(--muted); }
  .layout-gallery .pieces { grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); }
  .layout-gallery .piece-text p:not(.price), .layout-gallery .extra-photo { display: none; }
  .layout-journal main { max-width: 720px; }
  .layout-journal .post h3 { font-size: 1.4rem; }
  .layout-journal .piece { display: grid; grid-template-columns: 96px 1fr; gap: 12px; align-items: start; }
  .layout-journal .piece-photo { aspect-ratio: 1; margin: 0; }
</style>
</head>
<body class="layout-${content.theme.layout}">
<div class="banner" role="status"><span>Draft preview · only you can see this</span><a href="${e(options.editUrl)}">Back to editor</a></div>
<header>
  ${picture(content.profile.cover, options, "cover")}
  <div class="intro">
    <h1>${e(content.profile.name)}</h1>
    ${paragraphs(content.profile.introduction)}
  </div>
</header>
<main>${sections}</main>
</body>
</html>`;
}
