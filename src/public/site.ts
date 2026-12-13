import type { ImageReference, PublicReads, PublishedShop } from "../contracts";
import {
  renderHome, renderJournal, renderPiece, renderPieces, renderPost, renderShopNotFound, renderUnknownHost,
  paths, type PageContext,
} from "./pages";

export interface MediaSource {
  get(key: string): Promise<R2ObjectBody | null>;
}

export interface PublicSiteDeps {
  reads: PublicReads;
  media: MediaSource;
  cache: Cache;
  // Part of every cache key so a deploy never serves markup rendered by older code.
  version: string;
}

// SVG and other active formats could run script on the shop origin, so only raster images are served.
const servableImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);
const imageId = /^[A-Za-z0-9_-]{1,128}$/;
// Stored copies live a day; the revision in the key makes a publish visible immediately.
const storedPageControl = "public, max-age=86400";
const cacheStatusHeader = "X-Maker-Cache";

const pageHeaders = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy":
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Content-Type-Options": "nosniff",
};

type Resolved =
  | { kind: "page"; render: (ctx: PageContext) => string }
  | { kind: "media"; image: ImageReference }
  | { kind: "missing" };

function publishedImages(shop: PublishedShop): Map<string, ImageReference> {
  const { profile, products, posts } = shop.content;
  const images = [
    profile.cover, ...products.flatMap((product) => product.photos), ...posts.map((post) => post.photo),
  ];
  return new Map(images.filter((image): image is ImageReference => !!image).map((image) => [image.id, image]));
}

function resolve(shop: PublishedShop, pathname: string): Resolved {
  const { products, posts } = shop.content;
  if (pathname === "/") return { kind: "page", render: renderHome };
  if (pathname === paths.pieces) return { kind: "page", render: renderPieces };
  if (pathname === paths.journal) return { kind: "page", render: renderJournal };

  const match = /^\/(products|posts|media)\/([^/]+)$/.exec(pathname);
  if (!match) return { kind: "missing" };
  let key: string;
  try {
    key = decodeURIComponent(match[2]);
  } catch {
    return { kind: "missing" };
  }

  if (match[1] === "products") {
    const product = products.find((entry) => entry.slug === key);
    return product ? { kind: "page", render: (ctx) => renderPiece(ctx, product) } : { kind: "missing" };
  }
  if (match[1] === "posts") {
    const post = posts.find((entry) => entry.slug === key);
    return post ? { kind: "page", render: (ctx) => renderPost(ctx, post) } : { kind: "missing" };
  }
  const image = imageId.test(key) ? publishedImages(shop).get(key) : undefined;
  return image ? { kind: "media", image } : { kind: "missing" };
}

function withoutBody(response: Response, head: boolean): Response {
  return head ? new Response(null, response) : response;
}

function tagged(response: Response, cacheStatus: "hit" | "miss", clientControl: string): Response {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", clientControl);
  headers.set(cacheStatusHeader, cacheStatus);
  return new Response(response.body, { status: response.status, headers });
}

export class PublicSite {
  constructor(private readonly deps: PublicSiteDeps) {}

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const head = request.method === "HEAD";
    const shop = await this.deps.reads.readPublished(url.hostname);
    if (!shop) {
      return withoutBody(new Response(renderUnknownHost(), {
        status: 404, headers: { ...pageHeaders, "Cache-Control": "no-store" },
      }), head);
    }

    if (request.method !== "GET" && !head) {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const ctx: PageContext = { shop, origin: url.origin };
    const target = resolve(shop, url.pathname);
    if (target.kind === "missing") {
      return withoutBody(new Response(renderShopNotFound(ctx), {
        status: 404, headers: { ...pageHeaders, "Cache-Control": "no-cache" },
      }), head);
    }

    // Host, resource and published revision identify cached output; queries never vary it.
    const cacheKey = new Request(
      `${url.protocol}//${url.host}${url.pathname}?revision=${shop.revision}&version=${encodeURIComponent(this.deps.version)}`,
    );
    const response = target.kind === "page"
      ? await this.page(request, cacheKey, shop, () => target.render(ctx))
      : await this.image(cacheKey, shop, target.image);
    return withoutBody(response, head);
  }

  private async page(
    request: Request, cacheKey: Request, shop: PublishedShop, render: () => string,
  ): Promise<Response> {
    const etag = `"${this.deps.version}.${shop.revision}"`;
    // Browsers revalidate every visit so marking a piece sold shows on the very next load.
    const clientControl = "no-cache";
    if (request.headers.get("If-None-Match")?.split(/\s*,\s*/).includes(etag)) {
      return new Response(null, { status: 304, headers: { ETag: etag, "Cache-Control": clientControl } });
    }

    const cached = await this.deps.cache.match(cacheKey);
    if (cached) return tagged(cached, "hit", clientControl);

    const body = render();
    const headers = { ...pageHeaders, ETag: etag };
    await this.deps.cache.put(cacheKey, new Response(body, {
      headers: { ...headers, "Cache-Control": storedPageControl },
    }));
    return tagged(new Response(body, { headers }), "miss", clientControl);
  }

  private async image(cacheKey: Request, shop: PublishedShop, image: ImageReference): Promise<Response> {
    const clientControl = "public, max-age=86400";
    const cached = await this.deps.cache.match(cacheKey);
    if (cached) return tagged(cached, "hit", clientControl);

    const object = await this.deps.media.get(`${shop.siteId}/${image.id}`);
    const contentType = object?.httpMetadata?.contentType?.toLowerCase() ?? "";
    if (!object || !servableImageTypes.has(contentType)) {
      await object?.body.cancel();
      return new Response("Not found", {
        status: 404, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-cache" },
      });
    }

    const body = await object.arrayBuffer();
    const headers = {
      "Content-Type": contentType,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      ETag: object.httpEtag,
    };
    await this.deps.cache.put(cacheKey, new Response(body, {
      headers: { ...headers, "Cache-Control": storedPageControl },
    }));
    return tagged(new Response(body, { headers }), "miss", clientControl);
  }
}
