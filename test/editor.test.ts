import { applyD1Migrations, reset } from "cloudflare:test";
import { env, exports as workerExports } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";
import type { PublishedShop, ShopContent } from "../src/contracts";
import { R2MediaLibrary } from "../src/editor/media";
import { EditorRoutes } from "../src/editor/routes";
import { D1SiteStatus } from "../src/editor/status";
import { D1ShopStore } from "../src/store";
import worker from "../src/worker";

const dashboard = "http://dashboard.localhost";
const fern = "fern-and-spindle.shops.localhost";
const clay = "clay-finch.shops.localhost";

beforeEach(async () => {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await applyD1Migrations(env.DB, env.TEST_FIXTURES, "test_fixture_migrations");
});

function jpeg(size: number): Uint8Array {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  return bytes;
}

function as(user: string | null, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  if (user) headers.set("Cookie", `maker_fixture_user=${user}`);
  if (init.method && init.method !== "GET" && !headers.has("Origin")) headers.set("Origin", dashboard);
  return workerExports.default.fetch(`${dashboard}${path}`, { ...init, headers });
}

interface DraftResponse {
  draft: { revision: number | null; content: ShopContent };
  published: { revision: number; products: { slug: string; availability: string; url: string | null }[] } | null;
  shop: { url: string | null; ready: boolean };
  media: { imageBytes: number; siteBytes: number; usedBytes: number };
}

async function readDraft(user: string, siteId: string): Promise<DraftResponse> {
  const response = await as(user, `/sites/${siteId}/api/draft`);
  expect(response.status).toBe(200);
  return response.json<DraftResponse>();
}

async function upload(user: string, siteId: string, bytes: Uint8Array): Promise<Response> {
  return as(user, `/sites/${siteId}/api/media`, {
    method: "POST", body: bytes, headers: { "Content-Type": "image/jpeg" },
  });
}

async function uploadId(user: string, siteId: string): Promise<string> {
  const response = await upload(user, siteId, jpeg(2048));
  expect(response.status).toBe(201);
  return (await response.json<{ id: string }>()).id;
}

async function save(user: string, siteId: string, revision: number | null, content: unknown): Promise<Response> {
  return as(user, `/sites/${siteId}/api/draft`, {
    method: "PUT", body: JSON.stringify({ revision, content }), headers: { "Content-Type": "application/json" },
  });
}

async function saved(user: string, siteId: string, revision: number | null, content: unknown) {
  const response = await save(user, siteId, revision, content);
  expect(response.status, await response.clone().text()).toBe(200);
  return response.json<{ revision: number; content: ShopContent }>();
}

async function publish(user: string, siteId: string, revision: number): Promise<Response> {
  return as(user, `/sites/${siteId}/api/publish`, {
    method: "POST", body: JSON.stringify({ revision }), headers: { "Content-Type": "application/json" },
  });
}

async function visit(hostname: string): Promise<PublishedShop> {
  expect((await workerExports.default.fetch(`http://${hostname}/`)).status).toBe(200);
  const shop = await new D1ShopStore(env.DB).readPublished(hostname);
  if (!shop) throw new Error(`${hostname} has no published snapshot`);
  return shop;
}

test("a maker publishes a photographed piece and a post, then marks the piece sold at the same address", async () => {
  const start = await readDraft("owner-fern", "site-fern");
  const photo = await uploadId("owner-fern", "site-fern");
  const postPhoto = await uploadId("owner-fern", "site-fern");

  const first = await saved("owner-fern", "site-fern", start.draft.revision, {
    ...start.draft.content,
    products: [{
      slug: "", title: "Harbor Shawl", description: "Indigo-dyed wool.",
      price: { amountMinor: 12400, currency: "USD" }, availability: "available",
      photos: [{ id: photo, alt: "Indigo shawl folded on a bench" }],
    }, ...start.draft.content.products],
    posts: [{ slug: "", title: "Indigo week", body: "Three vats going.", photo: { id: postPhoto, alt: "Dye vats" } },
      ...start.draft.content.posts],
  });
  const shawl = first.content.products[0];
  expect(shawl.slug).toBe("harbor-shawl");
  expect(first.content.posts[0].slug).toBe("indigo-week");

  const before = await visit(fern);
  expect(before.content.products.map((p) => p.slug)).toEqual(["meadow-scarf"]);
  expect(JSON.stringify(before)).not.toContain(photo);

  const preview = await as("owner-fern", "/sites/site-fern/preview");
  expect(preview.status).toBe(200);
  expect(preview.headers.get("Cache-Control")).toBe("private, no-store");
  const previewHtml = await preview.text();
  expect(previewHtml).toContain("Harbor Shawl");
  expect(previewHtml).toContain(`/sites/site-fern/media/${photo}`);

  expect((await publish("owner-fern", "site-fern", first.revision)).status).toBe(200);
  const live = await visit(fern);
  expect(live.revision).toBe(first.revision);
  expect(live.content.products[0]).toMatchObject({
    slug: "harbor-shawl", availability: "available", photos: [{ id: photo, alt: "Indigo shawl folded on a bench" }],
  });
  expect(live.content.posts[0]).toMatchObject({ slug: "indigo-week", photo: { id: postPhoto } });

  const afterPublish = await readDraft("owner-fern", "site-fern");
  const link = afterPublish.published?.products.find((p) => p.slug === "harbor-shawl")?.url;
  expect(link).toBe(`http://${fern}/products/harbor-shawl`);
  expect(await (await workerExports.default.fetch(link!)).text()).toContain("Ask about this piece");

  const sold = await saved("owner-fern", "site-fern", afterPublish.draft.revision, {
    ...afterPublish.draft.content,
    products: afterPublish.draft.content.products.map((p) => p.slug === "harbor-shawl"
      ? { ...p, title: "Harbor Shawl (indigo)", availability: "sold" } : p),
  });
  expect((await visit(fern)).content.products[0].availability).toBe("available");
  expect((await publish("owner-fern", "site-fern", sold.revision)).status).toBe(200);

  const final = await visit(fern);
  expect(final.content.products[0]).toMatchObject({ slug: "harbor-shawl", title: "Harbor Shawl (indigo)", availability: "sold" });
  const relinked = await readDraft("owner-fern", "site-fern");
  expect(relinked.published?.products[0]).toEqual({ slug: "harbor-shawl", availability: "sold", url: link });
});

describe("draft images stay private", () => {
  const cases = [
    { name: "owner", user: "owner-fern", host: dashboard, status: 200 },
    { name: "other owner", user: "owner-clay", host: dashboard, status: 404 },
    { name: "signed out", user: null, host: dashboard, status: 401 },
    { name: "own shop host", user: "owner-fern", host: `http://${fern}`, status: 404 },
    { name: "other shop host", user: null, host: `http://${clay}`, status: 404 },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const id = await uploadId("owner-fern", "site-fern");
      const headers = new Headers();
      if (tc.user) headers.set("Cookie", `maker_fixture_user=${tc.user}`);
      const response = await workerExports.default.fetch(`${tc.host}/sites/site-fern/media/${id}`, { headers });
      expect(response.status).toBe(tc.status);
      if (tc.status === 200) {
        expect(response.headers.get("Cache-Control")).toBe("private, max-age=3600");
        expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg(2048));
      }
      expect((await workerExports.default.fetch(`http://${fern}/media/site-fern/${id}`)).status).toBe(404);
    });
  }
});

describe("draft edits stay private", () => {
  const cases = [
    { name: "other owner reads", user: "owner-clay", run: () => as("owner-clay", "/sites/site-fern/api/draft"), status: 404 },
    { name: "other owner previews", user: "owner-clay", run: () => as("owner-clay", "/sites/site-fern/preview"), status: 404 },
    { name: "signed out reads", user: null, run: () => as(null, "/sites/site-fern/api/draft"), status: 401 },
    { name: "signed out opens the editor", user: null, run: () => as(null, "/sites/site-fern/edit"), status: 401 },
    { name: "other owner saves", user: "owner-clay", run: () => save("owner-clay", "site-fern", 2, {}), status: 404 },
    { name: "other owner publishes", user: "owner-clay", run: () => publish("owner-clay", "site-fern", 2), status: 404 },
    { name: "other owner uploads", user: "owner-clay", run: () => upload("owner-clay", "site-fern", jpeg(100)), status: 404 },
    {
      name: "cross-site save", user: "owner-fern", status: 403,
      run: () => as("owner-fern", "/sites/site-fern/api/draft", {
        method: "PUT", body: JSON.stringify({ revision: 2, content: {} }), headers: { Origin: "https://attacker.example" },
      }),
    },
    {
      name: "cross-site publish", user: "owner-fern", status: 403,
      run: () => as("owner-fern", "/sites/site-fern/api/publish", {
        method: "POST", body: JSON.stringify({ revision: 2 }), headers: { Origin: "https://attacker.example" },
      }),
    },
    { name: "editor on a shop host", user: "owner-fern", run: () => workerExports.default.fetch(`http://${fern}/sites/site-fern/edit`), status: 404 },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const response = await tc.run();
      expect(response.status).toBe(tc.status);
      expect((await visit(fern)).revision).toBe(1);
      expect((await new D1ShopStore(env.DB).readDraft("owner-fern", "site-fern"))?.revision).toBe(2);
    });
  }

  test("the shop shows the draft only after it is published", async () => {
    const draft = await readDraft("owner-fern", "site-fern");
    expect(draft.draft.content.posts.map((post) => post.slug)).toEqual(["first-warp", "dye-notes"]);
    expect((await visit(fern)).content.posts.map((post) => post.slug)).toEqual(["first-warp"]);
    expect((await publish("owner-fern", "site-fern", 2)).status).toBe(200);
    expect((await visit(fern)).content.posts.map((post) => post.slug)).toEqual(["first-warp", "dye-notes"]);
  });

  test("a stale revision cannot overwrite a newer draft", async () => {
    const draft = await readDraft("owner-fern", "site-fern");
    await saved("owner-fern", "site-fern", 2, draft.draft.content);
    expect((await save("owner-fern", "site-fern", 2, draft.draft.content)).status).toBe(409);
    expect((await publish("owner-fern", "site-fern", 2)).status).toBe(409);
  });

  test("fixture sessions are off unless local development enables them", async () => {
    type Incoming = Parameters<typeof worker.fetch>[0];
    const call = (url: string, overrides: Partial<Parameters<typeof worker.fetch>[1]>) => worker.fetch(
      new Request(url, { headers: { Cookie: "maker_fixture_user=owner-fern" } }) as Incoming, { ...env, ...overrides },
    );
    expect((await call(`${dashboard}/sites/site-fern/api/draft`, { FIXTURE_SESSIONS: undefined })).status).toBe(401);
    expect((await call("https://dashboard.example/sites/site-fern/api/draft", { MAIN_HOST: "dashboard.example" })).status)
      .toBe(401);
    const signIn = await call(`${dashboard}/dev/sign-in?user=owner-fern`, { FIXTURE_SESSIONS: undefined });
    expect(signIn.status).not.toBe(303);
    expect(signIn.headers.get("Set-Cookie")).toBeNull();
  });
});

describe("uploads", () => {
  const limit = 1024 * 1024;
  const cases = [
    { name: "accepts a photo at the limit", body: () => jpeg(limit), status: 201 },
    { name: "rejects a declared oversized photo", body: () => jpeg(limit + 1), status: 413 },
    {
      name: "rejects an oversized streamed photo without a length", status: 413,
      body: () => new Blob([jpeg(limit), new Uint8Array(4096)]).stream(),
    },
    { name: "rejects a file that is not a photo", body: () => new TextEncoder().encode("<svg onload=alert(1)>"), status: 415 },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const response = await as("owner-fern", "/sites/site-fern/api/media", { method: "POST", body: tc.body() });
      expect(response.status).toBe(tc.status);
      const stored = await env.DB.prepare("SELECT count(*) AS n FROM media").first<{ n: number }>();
      const objects = await env.MEDIA.list({ prefix: "site-fern/" });
      expect(stored?.n).toBe(tc.status === 201 ? 1 : 0);
      expect(objects.objects.length).toBe(tc.status === 201 ? 1 : 0);
    });
  }

  test("enforces the per-site storage quota", async () => {
    const store = new D1ShopStore(env.DB);
    const routes = new EditorRoutes({
      session: { resolve: async () => ({ id: "owner-fern", displayName: "Mara Vale" }) },
      sites: store, drafts: store, status: new D1SiteStatus(env.DB),
      media: new R2MediaLibrary(env.DB, env.MEDIA, { imageBytes: 1000, siteBytes: 2500 }),
    });
    const send = async () => (await routes.handle(new Request(`${dashboard}/sites/site-fern/api/media`, {
      method: "POST", body: jpeg(1000), headers: { Origin: dashboard },
    })))?.status;
    expect([await send(), await send(), await send()]).toEqual([201, 201, 507]);
    expect((await env.MEDIA.list({ prefix: "site-fern/" })).objects.length).toBe(2);
  });

  test("another shop's photo cannot be referenced", async () => {
    const clayPhoto = await uploadId("owner-clay", "site-clay");
    const draft = await readDraft("owner-fern", "site-fern");
    const response = await save("owner-fern", "site-fern", 2, {
      ...draft.draft.content, profile: { ...draft.draft.content.profile, cover: { id: clayPhoto, alt: "" } },
    });
    expect(response.status).toBe(422);
  });
});

test("switching layouts and reordering sections keeps pieces and posts", async () => {
  const draft = await readDraft("owner-fern", "site-fern");
  const original = draft.draft.content;
  const steps: ShopContent["theme"][] = [
    { ...original.theme, layout: "journal", sections: ["journal", "gallery"] },
    { ...original.theme, layout: "journal", palette: "clay", typography: "sans", sections: ["journal"] },
    { ...original.theme, layout: "gallery", sections: ["gallery", "journal"] },
  ];
  let revision = 2;
  for (const theme of steps) {
    const result = await saved("owner-fern", "site-fern", revision, { ...original, theme });
    revision = result.revision;
    expect(result.content.products).toEqual(original.products);
    expect(result.content.posts).toEqual(original.posts);
    expect((await publish("owner-fern", "site-fern", revision)).status).toBe(200);
    const live = await visit(fern);
    expect(live.content.theme).toEqual(theme);
    expect(live.content.products).toEqual(original.products);
    expect(live.content.posts).toEqual(original.posts);
  }
  expect(await visit(clay)).toMatchObject({ revision: 1, content: { theme: { layout: "journal", palette: "clay" } } });
});

test("the editor page and script load for the owner on the dashboard", async () => {
  const page = await as("owner-fern", "/sites/site-fern/edit");
  expect(page.status).toBe(200);
  expect(page.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
  expect(await page.text()).toContain('<script src="/assets/editor.js" defer></script>');
  const script = await as(null, "/assets/editor.js");
  expect(script.headers.get("Content-Type")).toContain("text/javascript");
  expect(await script.text()).toContain("/api/publish");
});

describe("the editor uses the dashboard session outside local fixtures", () => {
  const secret = "fictional";
  const app = { ...env, FIXTURE_SESSIONS: undefined, SESSION_SECRET: secret };

  async function sessionCookie(subject: string): Promise<string> {
    const token = `token-${subject}`;
    const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token)));
    const digest = btoa(String.fromCharCode(...mac)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
    const provider = subject === "fixture-fern" ? "google" : "facebook";
    await env.DB.prepare("INSERT INTO dashboard_sessions (digest, provider, subject, expires) VALUES (?1, ?2, ?3, unixepoch() + 600)")
      .bind(digest, provider, subject).run();
    return `__Host-maker=${token}`;
  }

  const cases = [
    { name: "owner over HTTPS", subject: "fixture-fern", origin: "https://dashboard.localhost", status: 200 },
    { name: "other owner over HTTPS", subject: "fixture-clay", origin: "https://dashboard.localhost", status: 404 },
    { name: "owner over plain HTTP", subject: "fixture-fern", origin: dashboard, status: 401 },
    { name: "fixture cookie only", subject: null, origin: "https://dashboard.localhost", status: 401 },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const cookie = tc.subject ? await sessionCookie(tc.subject) : "maker_fixture_user=owner-fern";
      type Incoming = Parameters<typeof worker.fetch>[0];
      const response = await worker.fetch(
        new Request(`${tc.origin}/sites/site-fern/api/draft`, { headers: { Cookie: cookie } }) as Incoming, app,
      );
      expect(response.status).toBe(tc.status);
    });
  }

  test("the dashboard links each owned shop to its editor", async () => {
    type Incoming = Parameters<typeof worker.fetch>[0];
    const response = await worker.fetch(new Request("https://dashboard.localhost/", {
      headers: { Cookie: await sessionCookie("fixture-fern") },
    }) as Incoming, app);
    const page = await response.text();
    expect(page).toContain('href="/sites/site-fern/edit"');
    expect(page).not.toContain('href="/sites/site-clay/edit"');
  });
});
