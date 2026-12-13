import { applyD1Migrations, reset } from "cloudflare:test";
import { env, exports as workerExports } from "cloudflare:workers";
import { beforeEach, describe, expect, test } from "vitest";
import type { PublishedShop, PublicReads, ShopContent } from "../src/contracts";
import { contactHref } from "../src/public/contact";
import { PublicSite } from "../src/public/site";
import { D1ShopStore } from "../src/store";

const fern = "fern-and-spindle.shops.localhost";
const clay = "clay-finch.shops.localhost";

beforeEach(async () => {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await applyD1Migrations(env.DB, env.TEST_FIXTURES, "test_fixture_migrations");
});

function worker(host: string, path: string, init?: RequestInit): Promise<Response> {
  return workerExports.default.fetch(`http://${host}${path}`, init);
}

// A fresh named cache per site keeps revision-keyed entries from leaking between tests after reset().
async function freshSite(reads: PublicReads = new D1ShopStore(env.DB)): Promise<PublicSite> {
  return new PublicSite({
    reads, media: env.MEDIA, cache: await caches.open(crypto.randomUUID()), version: "test",
  });
}

function hrefs(body: string): string[] {
  return [...body.matchAll(/href="([^"]*)"/g)].map((match) => match[1].replaceAll("&amp;", "&"));
}

async function editAndPublish(owner: string, siteId: string, edit: (content: ShopContent) => ShopContent) {
  const store = new D1ShopStore(env.DB);
  const draft = await store.readDraft(owner, siteId);
  if (!draft) throw new Error(`${siteId} draft is missing`);
  const saved = await store.saveDraft(owner, siteId, draft.revision, edit(draft.content));
  if (saved.status !== "saved") throw new Error(`save failed: ${saved.status}`);
  expect(await store.publish(owner, siteId, saved.revision)).toMatchObject({ status: "published" });
}

async function addShop(slug: string, publication?: ShopContent) {
  const statements = [
    env.DB.prepare(`INSERT INTO site_requests (id, requesting_user_id, desired_slug, status)
      VALUES (?1, 'owner-fern', ?2, 'approved')`).bind(`request-${slug}`, slug),
    env.DB.prepare(`INSERT INTO sites (id, request_id, owner_id, slug) VALUES (?1, ?2, 'owner-fern', ?3)`)
      .bind(`site-${slug}`, `request-${slug}`, slug),
    env.DB.prepare(`INSERT INTO hostnames (hostname, site_id, status) VALUES (?1, ?2, 'ready')`)
      .bind(`${slug}.shops.localhost`, `site-${slug}`),
  ];
  if (publication) {
    statements.push(env.DB.prepare(`INSERT INTO publications (site_id, revision, content) VALUES (?1, 1, ?2)`)
      .bind(`site-${slug}`, JSON.stringify(publication)));
  }
  await env.DB.batch(statements);
}

describe("both fixture shops render for phones with distinct layouts", () => {
  const cases = [
    {
      name: "Fern & Spindle uses the photo-led gallery layout",
      host: fern,
      bodyClass: "layout-gallery palette-fern type-serif",
      layoutMarkers: ['class="hero"', 'class="grid"', 'class="post-list"'],
      otherLayoutMarkers: ['class="masthead"', 'class="shelf"'],
      sectionOrder: ['id="pieces"', 'id="journal"'],
      links: ["/products/meadow-scarf", "/posts/first-warp", "mailto:hello@fern-and-spindle.example"],
      visible: ["Fern &amp; Spindle", "Meadow Scarf", "$78.00", "Available", "The first warp"],
      hidden: ["Dye notes", "dye-notes", "Clay Finch"],
    },
    {
      name: "Clay Finch uses the journal-led layout",
      host: clay,
      bodyClass: "layout-journal palette-clay type-sans",
      layoutMarkers: ['class="masthead"', 'class="shelf"', 'class="cards"'],
      otherLayoutMarkers: ['class="hero"', 'class="grid"'],
      sectionOrder: ['id="journal"', 'id="pieces"'],
      links: ["/products/speckled-cup", "/posts/kiln-notes", "mailto:hello@clay-finch.example"],
      visible: ["Clay Finch", "Speckled Cup", "$32.00", "Sold", "Kiln notes"],
      hidden: ["Test tiles", "test-tiles", "Fern"],
    },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const response = await worker(tc.host, "/");
      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
      expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'");
      const body = await response.text();

      expect(body).toContain('<meta name="viewport" content="width=device-width, initial-scale=1">');
      expect(body).toContain(`<body class="${tc.bodyClass}">`);
      for (const marker of tc.layoutMarkers) expect(body).toContain(marker);
      for (const marker of tc.otherLayoutMarkers) expect(body).not.toContain(marker);
      expect(body.indexOf(tc.sectionOrder[0])).toBeLessThan(body.indexOf(tc.sectionOrder[1]));
      for (const link of tc.links) expect(hrefs(body)).toContain(link);
      for (const text of tc.visible) expect(body).toContain(text);
      for (const text of tc.hidden) expect(body).not.toContain(text);
    });
  }
});

describe("public routes are scoped to the requested host and its published snapshot", () => {
  const cases = [
    { name: "available piece", host: fern, path: "/products/meadow-scarf", status: 200,
      contains: ["Meadow Scarf", "$78.00", "Available", "Ask about this piece", "Handwoven linen in moss green."] },
    { name: "sold piece keeps its page", host: clay, path: "/products/speckled-cup", status: 200,
      contains: ["Speckled Cup", "$32.00", "Sold", "Ask about similar work", "found a home"] },
    { name: "published post", host: fern, path: "/posts/first-warp", status: 200,
      contains: ["The first warp", "I wound the linen warp this week."] },
    { name: "piece index", host: clay, path: "/products", status: 200, contains: ["Speckled Cup"] },
    { name: "journal index", host: fern, path: "/posts", status: 200, contains: ["The first warp"] },
    { name: "query strings do not change the resource", host: fern, path: "/?utm_source=market", status: 200,
      contains: ["Meadow Scarf"] },
    { name: "fern draft post", host: fern, path: "/posts/dye-notes", status: 404, contains: ["couldn"] },
    { name: "clay draft post", host: clay, path: "/posts/test-tiles", status: 404, contains: [] },
    { name: "other shop's piece", host: fern, path: "/products/speckled-cup", status: 404, contains: ["Fern &amp; Spindle"] },
    { name: "other shop's post", host: clay, path: "/posts/first-warp", status: 404, contains: ["Clay Finch"] },
    { name: "unknown page on a known shop", host: fern, path: "/admin", status: 404, contains: ["Fern &amp; Spindle"] },
    { name: "trailing segment", host: fern, path: "/products/meadow-scarf/photos", status: 404, contains: [] },
    { name: "unknown host", host: "unknown.shops.localhost", path: "/", status: 404, contains: ["Shop not found"] },
    { name: "suffix-extended host", host: `${fern}.example`, path: "/", status: 404, contains: ["Shop not found"] },
    { name: "unknown host product path", host: "unknown.shops.localhost", path: "/products/meadow-scarf", status: 404,
      contains: ["Shop not found"] },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      const response = await worker(tc.host, tc.path);
      expect(response.status).toBe(tc.status);
      const body = await response.text();
      for (const text of tc.contains) expect(body).toContain(text);
      if (tc.status === 404) expect(response.headers.get("X-Maker-Cache")).toBeNull();
    });
  }

  test("unknown hosts are never cached and write methods are refused", async () => {
    expect((await worker("unknown.shops.localhost", "/")).headers.get("Cache-Control")).toBe("no-store");
    const post = await worker(fern, "/", { method: "POST" });
    expect(post.status).toBe(405);
    expect(post.headers.get("Allow")).toBe("GET, HEAD");
    const head = await worker(fern, "/products/meadow-scarf", { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect(await (await worker("dashboard.localhost", "/")).text()).toContain("Open your shop");
  });

  test("a hostname that is not ready serves nothing", async () => {
    await env.DB.prepare("UPDATE hostnames SET status = 'failed' WHERE hostname = ?").bind(clay).run();
    expect((await worker(clay, "/products/speckled-cup")).status).toBe(404);
    expect((await worker(fern, "/")).status).toBe(200);
  });
});

describe("empty and unpublished shops", () => {
  const empty: ShopContent = {
    profile: { name: "Quiet Loom", introduction: "Opening soon.", contactUrl: "https://instagram.example/quietloom" },
    theme: { layout: "gallery", palette: "fern", typography: "sans", sections: ["gallery", "journal"] },
    products: [],
    posts: [],
  };

  const cases = [
    { name: "empty published shop, gallery layout", layout: "gallery" as const, path: "/",
      contains: ["Quiet Loom", "No pieces are listed yet", "No journal posts yet", "https://instagram.example/quietloom"] },
    { name: "empty published shop, journal layout", layout: "journal" as const, path: "/",
      contains: ["Quiet Loom", "No pieces are listed yet", "No journal posts yet", 'class="masthead"'] },
    { name: "empty piece index", layout: "gallery" as const, path: "/products", contains: ["No pieces are listed yet"] },
    { name: "empty journal index", layout: "journal" as const, path: "/posts", contains: ["No journal posts yet"] },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      await addShop("quiet-loom", { ...empty, theme: { ...empty.theme, layout: tc.layout } });
      const site = await freshSite();
      const response = await site.fetch(new Request(`http://quiet-loom.shops.localhost${tc.path}`));
      expect(response.status).toBe(200);
      const body = await response.text();
      for (const text of tc.contains) expect(body).toContain(text);
    });
  }

  test("an approved shop with a draft but no publication returns 404", async () => {
    await addShop("unpublished");
    const store = new D1ShopStore(env.DB);
    expect(await store.saveDraft("owner-fern", "site-unpublished", null, empty))
      .toEqual({ status: "saved", revision: 1 });
    const response = await (await freshSite()).fetch(new Request("http://unpublished.shops.localhost/"));
    expect(response.status).toBe(404);
    expect(await response.text()).not.toContain("Quiet Loom");
  });
});

describe("contact destination", () => {
  const scarf = { title: "Meadow Scarf", url: "https://fern-and-spindle.example/products/meadow-scarf" };
  const cases = [
    { name: "mailto gains a piece subject and link", url: "mailto:hello@fern.example", about: scarf,
      want: "mailto:hello@fern.example?subject=About%20%22Meadow%20Scarf%22&body=https%3A%2F%2Ffern-and-spindle.example%2Fproducts%2Fmeadow-scarf%0A%0A" },
    { name: "mailto without a piece is unchanged", url: "mailto:hello@fern.example", about: undefined,
      want: "mailto:hello@fern.example" },
    { name: "maker's own subject is kept", url: "mailto:hello@fern.example?subject=Orders", about: scarf,
      want: "mailto:hello@fern.example?subject=Orders" },
    { name: "maker's own body is kept", url: "mailto:hello@fern.example?body=Hi", about: scarf,
      want: "mailto:hello@fern.example?body=Hi&subject=About%20%22Meadow%20Scarf%22" },
    { name: "https messaging link", url: "https://wa.example/15550100", about: scarf, want: "https://wa.example/15550100" },
    { name: "sms link", url: "sms:+15550100", about: scarf, want: "sms:+15550100" },
    { name: "tel link", url: "tel:+15550100", about: undefined, want: "tel:+15550100" },
    { name: "javascript is dropped", url: "javascript:alert(1)", about: scarf, want: null },
    { name: "data is dropped", url: "data:text/html,hi", about: undefined, want: null },
    { name: "plain http is dropped", url: "http://insecure.example", about: undefined, want: null },
    { name: "relative text is dropped", url: "message me", about: undefined, want: null },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      expect(contactHref(tc.url, tc.about)).toBe(tc.want);
    });
  }

  test("the piece page links to the maker with that piece's address", async () => {
    const body = await (await worker(fern, "/products/meadow-scarf")).text();
    expect(hrefs(body)).toContain(
      `mailto:hello@fern-and-spindle.example?subject=About%20%22Meadow%20Scarf%22&body=${encodeURIComponent(`http://${fern}/products/meadow-scarf\n\n`)}`,
    );
  });

  test("an unsafe contact URL renders no message button", async () => {
    await editAndPublish("owner-fern", "site-fern", (content) => ({
      ...content, profile: { ...content.profile, contactUrl: "javascript:alert(1)" },
    }));
    const body = await (await (await freshSite()).fetch(new Request(`http://${fern}/products/meadow-scarf`))).text();
    expect(body).not.toContain("javascript:");
    expect(body).not.toContain('class="button"');
  });

  test("published text is escaped", async () => {
    await editAndPublish("owner-fern", "site-fern", (content) => ({
      ...content,
      products: content.products.map((product) => ({ ...product, title: '<img src=x onerror="alert(1)">' })),
    }));
    const body = await (await (await freshSite()).fetch(new Request(`http://${fern}/products/meadow-scarf`))).text();
    expect(body).not.toContain("<img src=x");
    expect(body).toContain("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;");
  });
});

describe("caching", () => {
  test("output is cached per host, resource and published revision", async () => {
    const site = await freshSite();
    const get = (host: string, path: string, headers?: HeadersInit) =>
      site.fetch(new Request(`http://${host}${path}`, { headers }));

    const first = await get(fern, "/products/meadow-scarf");
    expect(first.headers.get("X-Maker-Cache")).toBe("miss");
    expect(first.headers.get("Cache-Control")).toBe("no-cache");
    const etag = first.headers.get("ETag");
    expect(etag).toBe('"test.1"');
    expect(await first.text()).toContain("Available");

    expect((await get(fern, "/products/meadow-scarf")).headers.get("X-Maker-Cache")).toBe("hit");
    expect((await get(fern, "/products/meadow-scarf?ref=market")).headers.get("X-Maker-Cache")).toBe("hit");
    expect((await get(fern, "/")).headers.get("X-Maker-Cache")).toBe("miss");

    const clayHome = await get(clay, "/");
    expect(clayHome.headers.get("X-Maker-Cache")).toBe("miss");
    expect(await clayHome.text()).toContain("Clay Finch");
    const fernHome = await get(fern, "/");
    expect(fernHome.headers.get("X-Maker-Cache")).toBe("hit");
    expect(await fernHome.text()).not.toContain("Clay Finch");

    const revalidated = await get(fern, "/products/meadow-scarf", { "If-None-Match": etag! });
    expect(revalidated.status).toBe(304);

    await editAndPublish("owner-fern", "site-fern", (content) => ({
      ...content,
      products: content.products.map((product) => ({ ...product, title: "Linen Meadow Scarf", availability: "sold" })),
    }));

    const stale = await get(fern, "/products/meadow-scarf", { "If-None-Match": etag! });
    expect(stale.status).toBe(200);
    expect(stale.headers.get("X-Maker-Cache")).toBe("miss");
    expect(stale.headers.get("ETag")).toBe('"test.3"');
    const sold = await stale.text();
    expect(sold).toContain("Linen Meadow Scarf");
    expect(sold).toContain("Sold");
    expect(sold).toContain("Ask about similar work");
    expect(sold).not.toContain("Dye notes");

    expect((await get(clay, "/")).headers.get("X-Maker-Cache")).toBe("hit");
  });

  test("a new app version does not reuse cached markup", async () => {
    const cache = await caches.open(crypto.randomUUID());
    const reads = new D1ShopStore(env.DB);
    const request = () => new Request(`http://${fern}/`);
    const before = new PublicSite({ reads, media: env.MEDIA, cache, version: "a" });
    const after = new PublicSite({ reads, media: env.MEDIA, cache, version: "b" });
    expect((await before.fetch(request())).headers.get("X-Maker-Cache")).toBe("miss");
    expect((await before.fetch(request())).headers.get("X-Maker-Cache")).toBe("hit");
    expect((await after.fetch(request())).headers.get("X-Maker-Cache")).toBe("miss");
  });
});

describe("media is served only for images published on the requesting shop", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

  async function seedMedia() {
    await Promise.all([
      env.MEDIA.put("site-fern/cover-1", jpeg, { httpMetadata: { contentType: "image/jpeg" } }),
      env.MEDIA.put("site-fern/scarf-1", jpeg, { httpMetadata: { contentType: "image/webp" } }),
      env.MEDIA.put("site-fern/draft-photo", jpeg, { httpMetadata: { contentType: "image/png" } }),
      env.MEDIA.put("site-fern/vector", "<svg onload=alert(1)>", { httpMetadata: { contentType: "image/svg+xml" } }),
      env.MEDIA.put("site-clay/cup-1", jpeg, { httpMetadata: { contentType: "image/jpeg" } }),
    ]);
    await editAndPublish("owner-fern", "site-fern", (content) => ({
      ...content,
      profile: { ...content.profile, cover: { id: "cover-1", alt: "Linen on the loom" } },
      products: content.products.map((product) => ({
        ...product, photos: [{ id: "scarf-1", alt: "Moss scarf" }, { id: "vector", alt: "Diagram" }],
      })),
      posts: [...content.posts, { slug: "missing-photo", title: "Missing", body: "No object.", photo: { id: "gone", alt: "" } }],
    }));
    await editAndPublish("owner-clay", "site-clay", (content) => ({
      ...content,
      products: content.products.map((product) => ({ ...product, photos: [{ id: "cup-1", alt: "Cup" }] })),
    }));
    const store = new D1ShopStore(env.DB);
    const draft = await store.readDraft("owner-fern", "site-fern");
    expect(await store.saveDraft("owner-fern", "site-fern", draft!.revision, {
      ...draft!.content, posts: [...draft!.content.posts, {
        slug: "secret", title: "Secret", body: "Unpublished.", photo: { id: "draft-photo", alt: "" },
      }],
    })).toMatchObject({ status: "saved" });
  }

  const cases = [
    { name: "published cover", host: fern, id: "cover-1", status: 200, type: "image/jpeg" },
    { name: "published product photo", host: fern, id: "scarf-1", status: 200, type: "image/webp" },
    { name: "clay's own photo", host: clay, id: "cup-1", status: 200, type: "image/jpeg" },
    { name: "draft-only photo", host: fern, id: "draft-photo", status: 404 },
    { name: "fern photo through clay host", host: clay, id: "cover-1", status: 404 },
    { name: "clay photo through fern host", host: fern, id: "cup-1", status: 404 },
    { name: "published but not a raster image", host: fern, id: "vector", status: 404 },
    { name: "published reference without an object", host: fern, id: "gone", status: 404 },
    { name: "site-scoped key as path", host: fern, id: "site-fern%2Fcover-1", status: 404 },
    { name: "traversal", host: fern, id: "..%2Fsite-clay%2Fcup-1", status: 404 },
    { name: "unknown host", host: "unknown.shops.localhost", id: "cover-1", status: 404 },
  ];

  for (const tc of cases) {
    test(tc.name, async () => {
      await seedMedia();
      const site = await freshSite();
      const response = await site.fetch(new Request(`http://${tc.host}/media/${tc.id}`));
      expect(response.status).toBe(tc.status);
      if (tc.status !== 200) return;
      expect(response.headers.get("Content-Type")).toBe(tc.type);
      expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(jpeg);
      expect((await site.fetch(new Request(`http://${tc.host}/media/${tc.id}`))).headers.get("X-Maker-Cache")).toBe("hit");
    });
  }

  test("published pages reference only published images", async () => {
    await seedMedia();
    const site = await freshSite();
    const home = await (await site.fetch(new Request(`http://${fern}/`))).text();
    expect(home).toContain('src="/media/cover-1"');
    expect(home).toContain('src="/media/scarf-1"');
    expect(home).not.toContain("draft-photo");
    expect(home).not.toContain("Secret");
    const piece = await (await site.fetch(new Request(`http://${fern}/products/meadow-scarf`))).text();
    expect(piece).toContain(`<meta property="og:image" content="http://${fern}/media/scarf-1">`);
  });

  test("the deployed worker applies the same media rules", async () => {
    await seedMedia();
    expect((await worker(fern, "/media/cover-1")).status).toBe(200);
    expect((await worker(fern, "/media/draft-photo")).status).toBe(404);
    expect((await worker(clay, "/media/cover-1")).status).toBe(404);
  });
});

test("reads go through the published view only", async () => {
  const requested: string[] = [];
  const shop: PublishedShop = {
    siteId: "site-fern", hostname: fern, revision: 9,
    content: (await new D1ShopStore(env.DB).readPublished(fern))!.content,
  };
  const reads: PublicReads = {
    async readPublished(hostname) {
      requested.push(hostname);
      return hostname === fern ? shop : null;
    },
  };
  const site = await freshSite(reads);
  expect((await site.fetch(new Request(`http://${fern}/`))).headers.get("ETag")).toBe('"test.9"');
  expect((await site.fetch(new Request(`http://${clay}/`))).status).toBe(404);
  expect(requested).toEqual([fern, clay]);
});
