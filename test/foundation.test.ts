import { applyD1Migrations, reset, type D1Migration } from "cloudflare:test";
import { env, exports as workerExports } from "cloudflare:workers";
import { beforeEach, expect, test } from "vitest";
import { FakeHostnameProvisioner } from "../fixtures/provisioner";
import type { Env as WorkerEnv, PublishedShop, ShopContent } from "../src/contracts";
import { D1ShopStore } from "../src/store";

declare global {
  namespace Cloudflare {
    interface Env extends WorkerEnv {
      TEST_MIGRATIONS: D1Migration[];
      TEST_FIXTURES: D1Migration[];
    }

    interface GlobalProps {
      mainModule: typeof import("../src/worker");
    }
  }
}

const fern = "fern-and-spindle.shops.localhost";
const clay = "clay-finch.shops.localhost";

beforeEach(async () => {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await applyD1Migrations(env.DB, env.TEST_FIXTURES, "test_fixture_migrations");
});

async function visit(hostname: string): Promise<PublishedShop> {
  expect((await workerExports.default.fetch(`http://${hostname}/`)).status).toBe(200);
  const shop = await new D1ShopStore(env.DB).readPublished(hostname);
  if (!shop) throw new Error(`${hostname} has no published snapshot`);
  return shop;
}

test("both fixture hosts expose only their own published snapshot", async () => {
  const [fernShop, clayShop] = await Promise.all([visit(fern), visit(clay)]);

  expect(fernShop).toMatchObject({
    hostname: fern, siteId: "site-fern", revision: 1, content: {
      profile: { name: "Fern & Spindle" }, theme: { layout: "gallery" },
      products: [{ slug: "meadow-scarf", availability: "available" }],
    },
  });
  expect(clayShop).toMatchObject({
    hostname: clay, siteId: "site-clay", revision: 1, content: {
      profile: { name: "Clay Finch" }, theme: { layout: "journal" },
      products: [{ slug: "speckled-cup", availability: "sold" }],
    },
  });
  expect(fernShop.content.posts.map((post) => post.slug)).toEqual(["first-warp"]);
  expect(clayShop.content.posts.map((post) => post.slug)).toEqual(["kiln-notes"]);
});

test("routing requires an exact, ready hostname and hides private media", async () => {
  await env.MEDIA.put("site-fern/private-photo", "private fixture");
  expect(await (await env.MEDIA.get("site-fern/private-photo"))?.text()).toBe("private fixture");
  expect((await workerExports.default.fetch(`http://${fern}/media/site-fern/private-photo`)).status).toBe(404);
  expect((await workerExports.default.fetch(`http://${clay}/media/site-fern/private-photo`)).status).toBe(404);
  expect((await workerExports.default.fetch("http://unknown.shops.localhost/")).status).toBe(404);
  expect((await workerExports.default.fetch(`http://${fern}.example/`)).status).toBe(404);
  expect(await (await workerExports.default.fetch("http://dashboard.localhost/")).text()).toContain("Open your shop");
  await env.DB.prepare("UPDATE hostnames SET status = 'pending' WHERE hostname = ?").bind(fern).run();
  expect((await workerExports.default.fetch(`http://${fern}/`)).status).toBe(404);
});

test("provider subjects and draft access are scoped to their owner", async () => {
  const store = new D1ShopStore(env.DB);
  expect(await store.findUser({ provider: "google", subject: "fixture-fern" }))
    .toMatchObject({ id: "owner-fern" });
  expect(await store.findUser({ provider: "facebook", subject: "fixture-clay" }))
    .toMatchObject({ id: "owner-clay" });
  expect(await store.findUser({ provider: "facebook", subject: "fixture-fern" })).toBeNull();
  expect(await store.findOwnedSite("owner-fern", "site-clay")).toBeNull();
  expect(await store.findOwnedSite("owner-clay", "site-fern")).toBeNull();
  expect(await store.readDraft("owner-clay", "site-fern")).toBeNull();
  expect(await store.readDraft("owner-fern", "site-clay")).toBeNull();
  expect((await store.readDraft("owner-fern", "site-fern"))?.content.posts.map((post) => post.slug))
    .toEqual(["first-warp", "dye-notes"]);
  expect((await store.readDraft("owner-clay", "site-clay"))?.content.posts.map((post) => post.slug))
    .toEqual(["kiln-notes", "test-tiles"]);
});

test("a saved draft stays private until its owner publishes that revision", async () => {
  const store = new D1ShopStore(env.DB);
  const clayPublished = await visit(clay);
  const clayDraft = await store.readDraft("owner-clay", "site-clay");
  const draft = await store.readDraft("owner-fern", "site-fern");
  if (!draft) throw new Error("Fern draft is missing");
  const changed: ShopContent = {
    ...draft.content,
    theme: { ...draft.content.theme, layout: "journal" },
    products: draft.content.products.map((product) => ({
      ...product, title: "Linen Meadow Scarf", availability: "sold",
    })),
  };
  expect(await store.saveDraft("owner-clay", "site-fern", draft.revision, changed))
    .toEqual({ status: "not-found" });
  expect(await store.publish("owner-clay", "site-fern", draft.revision)).toEqual({ status: "not-found" });

  const revision = draft.revision + 1;
  const saves = await Promise.all([
    store.saveDraft("owner-fern", "site-fern", draft.revision, changed),
    store.saveDraft("owner-fern", "site-fern", draft.revision, changed),
  ]);
  expect(saves).toContainEqual({ status: "saved", revision });
  expect(saves).toContainEqual({ status: "conflict" });
  expect(await store.publish("owner-fern", "site-fern", draft.revision)).toEqual({ status: "conflict" });
  expect((await visit(fern)).revision).toBe(1);

  expect(await store.publish("owner-fern", "site-fern", revision)).toEqual({ status: "published", revision });
  expect(await store.publish("owner-fern", "site-fern", revision)).toEqual({ status: "published", revision });
  expect(await visit(fern)).toEqual({ hostname: fern, siteId: "site-fern", revision, content: changed });
  expect((await visit(fern)).content.products[0].slug).toBe("meadow-scarf");
  expect(await visit(clay)).toEqual(clayPublished);
  expect(await store.readDraft("owner-clay", "site-clay")).toEqual(clayDraft);
});

test("a new shop can start a draft and stays private until first publication", async () => {
  const store = new D1ShopStore(env.DB);
  await env.DB.batch([
    env.DB.prepare(`INSERT INTO site_requests (id, requesting_user_id, desired_slug, status)
      VALUES ('request-new', 'owner-fern', 'new-shop', 'approved')`),
    env.DB.prepare(`INSERT INTO sites (id, request_id, owner_id, slug)
      VALUES ('site-new', 'request-new', 'owner-fern', 'new-shop')`),
    env.DB.prepare(`INSERT INTO hostnames (hostname, site_id, status)
      VALUES ('new-shop.shops.localhost', 'site-new', 'ready')`),
  ]);
  const draft = await store.readDraft("owner-fern", "site-fern");
  if (!draft) throw new Error("Fern draft is missing");
  expect(await store.saveDraft("owner-fern", "site-new", null, draft.content))
    .toEqual({ status: "saved", revision: 1 });
  expect(await store.saveDraft("owner-fern", "site-new", null, draft.content))
    .toEqual({ status: "conflict" });
  expect(await store.readPublished("new-shop.shops.localhost")).toBeNull();
  expect(await store.publish("owner-fern", "site-new", 1)).toEqual({ status: "published", revision: 1 });
  expect((await visit("new-shop.shops.localhost")).content).toEqual(draft.content);
});

test("the fake provisioner retries the same hostname without crossing sites", async () => {
  const provisioner = new FakeHostnameProvisioner([
    { state: "failed", reason: "Fixture failure" }, { state: "pending" }, { state: "ready" },
  ]);
  const target = { siteId: "site-fern", hostname: fern };
  expect(await provisioner.provision(target)).toEqual({ state: "failed", reason: "Fixture failure" });
  expect(await provisioner.provision(target)).toEqual({ state: "pending" });
  expect(await provisioner.provision({ siteId: "site-clay", hostname: clay }))
    .toEqual({ state: "failed", reason: "Fixture failure" });
  expect(await provisioner.provision(target)).toEqual({ state: "ready" });
  expect(await provisioner.provision(target)).toEqual({ state: "ready" });
  expect(await provisioner.provision({ siteId: "site-clay", hostname: fern.toUpperCase() }))
    .toMatchObject({ state: "failed" });
});
