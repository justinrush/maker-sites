import type { CurrentUser, Publishing, ShopContent, ShopSnapshot, SiteOwnership, User } from "../contracts";
import { postPath, productPath } from "../paths";
import { prepareDraft, publishProblems } from "./content";
import { editorPage, editorScript, signedOutPage } from "./page";
import { renderPreview } from "./preview";
import { readCapped, type MediaLimits, type StoredImage, type UploadResult } from "./media";
import type { SiteStatus } from "./status";

export interface MediaLibrary {
  readonly limits: MediaLimits;
  upload(siteId: string, body: ReadableStream<Uint8Array> | null, declaredLength: number | null): Promise<UploadResult>;
  imageIds(siteId: string): Promise<Set<string>>;
  usage(siteId: string): Promise<number>;
  read(siteId: string, imageId: string): Promise<StoredImage | null>;
}

export interface SiteStatusReads {
  read(siteId: string): Promise<SiteStatus>;
}

export interface EditorDeps {
  session: CurrentUser;
  sites: SiteOwnership;
  drafts: Publishing;
  status: SiteStatusReads;
  media: MediaLibrary;
}

export const maxDraftBytes = 256 * 1024;

const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
};

const pageCsp = "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' blob:; style-src 'unsafe-inline'; "
  + "form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const previewCsp = "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status, headers: { ...privateHeaders, "Content-Type": "application/json; charset=utf-8" },
  });
}

function html(body: string, csp: string, status = 200): Response {
  return new Response(body, {
    status, headers: { ...privateHeaders, "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": csp },
  });
}

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: privateHeaders });
}

function methodNotAllowed(allow: string): Response {
  return new Response("Method not allowed", { status: 405, headers: { ...privateHeaders, Allow: allow } });
}

function starterContent(slug: string): ShopContent {
  const name = slug.split("-").filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join(" ");
  return {
    profile: { name, introduction: "", contactUrl: "" },
    theme: { layout: "gallery", palette: "fern", typography: "serif", sections: ["gallery", "journal"] },
    products: [],
    posts: [],
  };
}

async function readJson(request: Request): Promise<unknown> {
  const declared = Number(request.headers.get("Content-Length") ?? "0");
  if (declared > maxDraftBytes) return undefined;
  if (!request.body) return undefined;
  const bytes = await readCapped(request.body, maxDraftBytes);
  if (!bytes) return undefined;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return undefined;
  }
}

function shopBase(url: URL, hostname: string | null): string | null {
  return hostname && `${url.protocol}//${hostname}${url.port ? `:${url.port}` : ""}`;
}

function publishedSummary(snapshot: ShopSnapshot | null, base: string | null) {
  const link = (path: string) => base && base + path;
  return snapshot && {
    revision: snapshot.revision,
    products: snapshot.content.products.map(({ slug, availability }) => ({ slug, availability, url: link(productPath(slug)) })),
    posts: snapshot.content.posts.map(({ slug }) => ({ slug, url: link(postPath(slug)) })),
  };
}

function writeFailure(status: "conflict" | "not-found"): Response {
  return status === "conflict"
    ? json({ error: "This draft changed on another screen. Reload to continue." }, 409)
    : json({ error: "Shop not found" }, 404);
}

const uploadErrors: Record<Exclude<UploadResult["status"], "stored">, { status: number; message: (limit: number) => string }> = {
  "too-large": { status: 413, message: (limit) => `Photos can be at most ${Math.round(limit / 1024)} KB after resizing` },
  "quota-exceeded": { status: 507, message: (limit) => `This shop has used its ${Math.round(limit / 1024 / 1024)} MB of photo storage` },
  "unsupported-type": { status: 415, message: () => "Upload a JPEG, PNG or WebP photo" },
};

export class EditorRoutes {
  constructor(private readonly deps: EditorDeps) {}

  // Returns null for paths the editor does not own so the caller can fall through.
  async handle(request: Request): Promise<Response | null> {
    const url = new URL(request.url);
    if (url.pathname === "/assets/editor.js") {
      if (request.method !== "GET" && request.method !== "HEAD") return methodNotAllowed("GET, HEAD");
      return new Response(editorScript, {
        headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" },
      });
    }

    const match = /^\/sites\/([A-Za-z0-9_-]{1,64})\/(edit|preview|api\/draft|api\/publish|api\/media|media\/([A-Za-z0-9-]{1,64}))$/
      .exec(url.pathname);
    if (!match) return null;
    const [, siteId, route, imageId] = match;
    const isPage = route === "edit" || route === "preview";

    if (request.method !== "GET" && request.method !== "HEAD") {
      const origin = request.headers.get("Origin");
      if (origin !== url.origin) return json({ error: "Cross-site request refused" }, 403);
    }

    const user = await this.deps.session.resolve(request);
    if (!user) return isPage ? html(signedOutPage(), pageCsp, 401) : json({ error: "Sign in to edit your shop" }, 401);
    const site = await this.deps.sites.findOwnedSite(user.id, siteId);
    if (!site) return isPage ? notFound() : json({ error: "Shop not found" }, 404);

    switch (route) {
      case "edit":
        if (request.method !== "GET") return methodNotAllowed("GET");
        return html(editorPage(), pageCsp);
      case "preview":
        if (request.method !== "GET") return methodNotAllowed("GET");
        return this.preview(user, siteId, site.slug);
      case "api/draft":
        if (request.method === "GET") return this.readDraft(url, user, siteId, site.slug);
        if (request.method === "PUT") return this.saveDraft(request, user, siteId);
        return methodNotAllowed("GET, PUT");
      case "api/publish":
        if (request.method !== "POST") return methodNotAllowed("POST");
        return this.publish(request, user, siteId);
      case "api/media":
        if (request.method !== "POST") return methodNotAllowed("POST");
        return this.upload(request, siteId);
      default:
        if (request.method !== "GET") return methodNotAllowed("GET");
        return this.image(siteId, imageId);
    }
  }

  private async preview(user: User, siteId: string, slug: string): Promise<Response> {
    const draft = await this.deps.drafts.readDraft(user.id, siteId);
    const content = draft?.content ?? starterContent(slug);
    return html(renderPreview(content, {
      imageUrl: (id) => `/sites/${siteId}/media/${id}`,
      editUrl: `/sites/${siteId}/edit`,
    }), previewCsp);
  }

  private async readDraft(url: URL, user: User, siteId: string, slug: string): Promise<Response> {
    const [draft, status, usedBytes] = await Promise.all([
      this.deps.drafts.readDraft(user.id, siteId),
      this.deps.status.read(siteId),
      this.deps.media.usage(siteId),
    ]);
    const base = shopBase(url, status.hostname);
    return json({
      siteId,
      draft: draft ?? { revision: null, content: starterContent(slug) },
      published: publishedSummary(status.published, base),
      shop: { url: base, ready: status.hostnameReady },
      media: { ...this.deps.media.limits, usedBytes },
    });
  }

  private async saveDraft(request: Request, user: User, siteId: string): Promise<Response> {
    const body = await readJson(request);
    if (typeof body !== "object" || body === null) return json({ error: "Send the draft as JSON" }, 400);
    const { revision, content } = body as { revision?: unknown; content?: unknown };
    if (revision !== null && !(typeof revision === "number" && Number.isSafeInteger(revision))) {
      return json({ error: "Revision must be a number or null" }, 400);
    }

    const [current, status, imageIds] = await Promise.all([
      this.deps.drafts.readDraft(user.id, siteId),
      this.deps.status.read(siteId),
      this.deps.media.imageIds(siteId),
    ]);
    const snapshots = [current?.content, status.published?.content].filter((entry) => entry !== undefined);
    const prepared = prepareDraft(content, {
      knownProductSlugs: new Set(snapshots.flatMap((entry) => entry.products.map((product) => product.slug))),
      knownPostSlugs: new Set(snapshots.flatMap((entry) => entry.posts.map((post) => post.slug))),
      imageIds,
    });
    if (!prepared.ok) return json({ error: prepared.error }, 422);

    const result = await this.deps.drafts.saveDraft(user.id, siteId, revision, prepared.content);
    if (result.status !== "saved") return writeFailure(result.status);
    return json({ revision: result.revision, content: prepared.content });
  }

  private async publish(request: Request, user: User, siteId: string): Promise<Response> {
    const body = await readJson(request);
    const revision = (body as { revision?: unknown } | undefined)?.revision;
    if (typeof revision !== "number" || !Number.isSafeInteger(revision)) return json({ error: "Choose a saved draft to publish" }, 400);

    const draft = await this.deps.drafts.readDraft(user.id, siteId);
    if (!draft || draft.revision !== revision) return writeFailure("conflict");
    const problems = publishProblems(draft.content);
    if (problems.length) return json({ error: problems.join(". ") }, 422);

    const result = await this.deps.drafts.publish(user.id, siteId, revision);
    if (result.status !== "published") return writeFailure(result.status);
    return json({ revision: result.revision });
  }

  private async upload(request: Request, siteId: string): Promise<Response> {
    const header = request.headers.get("Content-Length");
    const declared = header === null ? null : Number(header);
    const result = await this.deps.media.upload(siteId, request.body, Number.isFinite(declared) ? declared : null);
    if (result.status === "stored") return json({ id: result.id, bytes: result.bytes }, 201);
    const failure = uploadErrors[result.status];
    const limit = "limit" in result ? result.limit : 0;
    return json({ error: failure.message(limit) }, failure.status);
  }

  private async image(siteId: string, imageId: string): Promise<Response> {
    const image = await this.deps.media.read(siteId, imageId);
    if (!image) return notFound();
    return new Response(image.body, {
      headers: {
        "Content-Type": image.contentType,
        "Content-Length": String(image.size),
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  }
}
