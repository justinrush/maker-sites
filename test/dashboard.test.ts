import worker from "../src/worker";
import type { ShopContent } from "../src/contracts";
import { applyD1Migrations, reset } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { FakeHostnameProvisioner } from "../fixtures/provisioner";
import { Sessions } from "../src/auth";
import { dashboard, type AppEnv } from "../src/dashboard";
import { CloudflareDomains } from "../src/requests";

const origin = "https://dashboard.localhost";
const app: AppEnv = {
  DB: env.DB, MEDIA: env.MEDIA, MAIN_HOST: env.MAIN_HOST, SHOP_SUFFIX: env.SHOP_SUFFIX,
  SESSION_SECRET: "fictional", OPERATOR_IDENTITY: "google:operator",
  GOOGLE_CLIENT_ID: "client", GOOGLE_CLIENT_SECRET: "secret",
  FACEBOOK_APP_ID: "app", FACEBOOK_APP_SECRET: "secret",
};

let provisioner: FakeHostnameProvisioner;
beforeEach(async () => {
  await reset();
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  await applyD1Migrations(env.DB, env.TEST_FIXTURES, "test_fixture_migrations");
  provisioner = new FakeHostnameProvisioner([
    { state: "failed", reason: "Fixture failure" }, { state: "pending" }, { state: "ready" },
  ]);
});
afterEach(() => { vi.unstubAllGlobals(); });

function visit(path: string, cookie = "", body?: string, source = origin) {
  return dashboard(new Request(origin + path, {
    method: body === undefined ? "GET" : "POST", body, headers: { Cookie: cookie, Origin: source },
  }), app, provisioner);
}

function cookieFrom(response: Response, name: string) {
  const value = response.headers.getAll("Set-Cookie").find(c => c.startsWith(name + "="))!;
  expect(value).toContain("Secure; HttpOnly; SameSite=Lax");
  expect(value).not.toContain("Domain=");
  return value.split(";")[0];
}

async function start(provider: string, cookie = "") {
  const response = await visit("/auth/" + provider + (cookie ? "/link" : "/start"), cookie, "");
  const url = new URL(response.headers.get("Location")!);
  const callback = "/auth/" + provider + "/callback";
  expect(url.searchParams.get("redirect_uri")).toBe(origin + callback);
  if (provider === "google") expect(url.searchParams.get("code_challenge_method")).toBe("S256");
  return {
    path: callback + "?code=test&state=" + url.searchParams.get("state"),
    cookies: cookieFrom(response, "__Host-flow") + "; " + cookie,
  };
}

// Exercise workerd's Request validation even when provider responses are simulated.
function checkProviderRequests(calls: unknown[][]) {
  for (const [url, options] of calls) {
    const request = new Request(url as string, options as RequestInit);
    expect(request.redirect).toBe("manual");
  }
}

async function authenticate(provider: string, subject: string, cookie = "") {
  const { path, cookies } = await start(provider, cookie);
  const network = vi.fn()
    .mockResolvedValueOnce(Response.json({ access_token: "fictional-token" }))
    .mockResolvedValueOnce(Response.json({
      [provider === "google" ? "sub" : "id"]: subject, name: "<Maker>",
    }));
  vi.stubGlobal("fetch", network);
  const response = await visit(path, cookies);
  checkProviderRequests(network.mock.calls);
  expect(network.mock.calls[0][1].body.get("redirect_uri")).toBe(origin + path.split("?")[0]);
  expect(network.mock.calls[1][1].headers.Authorization).toBe("Bearer fictional-token");
  expect((await visit(path, cookies)).status).toBe(400);
  expect(network).toHaveBeenCalledTimes(2);
  return response;
}

async function login(provider: string, subject: string) {
  return cookieFrom(await authenticate(provider, subject), "__Host-maker");
}

test("two owners request shops, operator decides once and setup resumes on the original site", async () => {
  const fern = await login("google", "fixture-fern");
  const clay = await login("facebook", "fixture-clay");
  const operator = await login("google", "operator");
  const attempts = vi.spyOn(provisioner, "provision");
  for (const slug of ["probe", "clay-finch", "two.labels", "-invalid", "xn--abc"]) {
    expect((await visit("/requests", fern, "slug=" + slug)).status).toBe(409);
  }
  expect((await visit("/requests", fern, "slug=Wool&owner=owner-clay")).status).toBe(303);
  expect((await visit("/requests", clay, "slug=wool")).status).toBe(409);
  expect((await visit("/requests", clay, "slug=kiln")).status).toBe(303);
  expect(await (await visit("/", fern)).text()).not.toContain("kiln.shops");
  const queue = await (await visit("/", operator)).text();
  expect(queue).toContain("wool.shops");
  expect(queue).toContain("kiln.shops");
  const requestId = (slug: string) => env.DB.prepare("SELECT id FROM site_requests WHERE desired_slug=?")
    .bind(slug).first<string>("id");
  const approve = "/review/" + await requestId("wool") + "/approve";
  const decline = "/review/" + await requestId("kiln") + "/decline";
  expect((await visit(approve, fern, "")).status).toBe(403);
  expect((await visit(decline, clay, "")).status).toBe(403);
  expect((await visit(decline, operator, "reason=Try+%3Cagain%3E")).status).toBe(303);
  expect(await (await visit("/", clay)).text()).toContain("declined · Try &lt;again&gt;");
  expect((await visit(decline.replace("decline", "approve"), operator, "")).status).toBe(409);
  const results = await Promise.all([visit(approve, operator, ""), visit(approve, operator, "")]);
  expect(results.map(r => r.status)).toEqual([303, 303]);
  expect(attempts).toHaveBeenCalledTimes(1);
  const rows = await env.DB.prepare("SELECT id,owner_id FROM sites WHERE slug='wool'").all();
  expect(rows.results).toEqual([{ id: expect.any(String), owner_id: "owner-fern" }]);
  const siteId = rows.results[0].id;
  const retry = "/retry/" + siteId;
  expect(await (await visit("/", fern)).text()).toContain("setup: failed");
  expect((await visit(retry, clay, "owner=owner-fern")).status).toBe(404);
  expect(attempts).toHaveBeenCalledTimes(1);
  expect((await visit(retry, fern, "")).status).toBe(303);
  expect(await (await visit("/", fern)).text()).toContain("setup: pending");
  expect((await visit(retry, operator, "")).status).toBe(303);
  expect(await (await visit("/", fern)).text()).toMatch(/wool\.shops\.localhost<\/strong><p>Request: approved\s*<br>Address setup: ready/);
  expect(attempts.mock.calls).toEqual(Array(3).fill([{ siteId, hostname: "wool.shops.localhost" }]));
});

test("linking preserves ownership and does not transfer operator permissions", async () => {
  const fern = await login("google", "fixture-fern");
  expect((await authenticate("facebook", "fixture-clay", fern)).status).toBe(409);
  expect((await authenticate("facebook", "second", fern)).status).toBe(303);
  const linked = await login("facebook", "second");
  expect(await (await visit("/", linked)).text()).toContain("fern-and-spindle");
  const operator = await login("google", "operator");
  expect((await authenticate("facebook", "third", operator)).status).toBe(303);
  const alternative = await login("facebook", "third");
  const html = await (await visit("/", alternative)).text();
  expect(html).toContain("&lt;Maker&gt;");
  expect(html).not.toContain("Operator review");
});

test("reject foreign origins, wrong browsers, provider mixups, stale links and signed-out writes", async () => {
  const fern = await login("google", "fixture-fern");
  expect((await visit("/requests", fern, "slug=test", "https://clay-finch.shops.localhost")).status).toBe(403);
  const other = new Request("https://clay-finch.shops.localhost/", { headers: { Cookie: fern } });
  expect(await new Sessions(app).resolve(other)).toBeNull();
  const { path, cookies } = await start("facebook", fern);
  expect((await visit(path, fern)).status).toBe(400);
  expect((await visit(path.replace("facebook", "google"), cookies)).status).toBe(400);
  expect((await visit("/logout", fern, "")).status).toBe(303);
  expect((await visit(path, cookies)).status).toBe(400);
  expect((await visit("/requests", fern, "slug=test")).status).toBe(401);
  expect((await visit("/auth/instagram/start", "", "")).status).toBe(401);
});

test("Cloudflare adapter attaches once, waits for certificate coverage and refuses other services", async () => {
  const domains = new CloudflareDomains({ ...app, CF_ACCOUNT_ID: "example", CF_ZONE_ID: "zone",
    WORKER_NAME: "maker", PROVISIONER_API_TOKEN: "fake" });
  const target = { hostname: "wool.shops.localhost", siteId: "example" };
  const binding = { hostname: target.hostname, service: "maker", zone_id: "zone" };
  const network = vi.fn();
  vi.stubGlobal("fetch", network);
  for (const result of [[], binding, [binding], [{ status: "active", hosts: ["*.localhost"] }],
    [binding], [{ status: "active", hosts: [target.hostname] }], [{ ...binding, service: "other" }]]) {
    network.mockResolvedValueOnce(Response.json({ success: true, result }));
  }
  for (const expected of ["pending", "pending", "ready", "failed"]) {
    expect((await domains.provision(target)).state).toBe(expected);
  }
  checkProviderRequests(network.mock.calls);
  expect(network.mock.calls.filter(([, options]) => options.method === "PUT")).toHaveLength(1);
});

test("expired flows and rejected token exchanges never create sessions", async () => {
  const expired = await start("google");
  await env.DB.prepare("UPDATE oauth_flows SET expires=0").run();
  const network = vi.fn().mockResolvedValueOnce(new Response("private error", { status: 400 }));
  vi.stubGlobal("fetch", network);
  expect((await visit(expired.path, expired.cookies)).status).toBe(400);
  expect(network).not.toHaveBeenCalled();
  const current = await start("google");
  const response = await visit(current.path, current.cookies);
  expect(response.status).toBe(400);
  expect(await response.text()).not.toContain("private error");
  expect(await env.DB.prepare("SELECT * FROM dashboard_sessions").first()).toBeNull();

  const fern = await login("google", "fixture-fern");
  await env.DB.prepare("UPDATE dashboard_sessions SET expires=0").run();
  expect((await visit("/requests", fern, "slug=example")).status).toBe(401);
});

test("a new Google session carries an approved shop through preview, publication and sale", async () => {
  provisioner = new FakeHostnameProvisioner();
  const maker = await login("google", "new-weaver");
  const other = await login("google", "fixture-fern");
  const operator = await login("google", "operator");
  expect((await visit("/requests", maker, "slug=loom")).status).toBe(303);
  const request = await env.DB.prepare("SELECT id FROM site_requests WHERE desired_slug='loom'").first("id");
  expect((await visit(`/review/${request}/approve`, operator, "")).status).toBe(303);
  const home = await (await visit("/", maker)).text();
  const base = home.match(/href="(\/sites\/[^"]+)\/edit"/)?.[1];
  expect(base).toBeTruthy();

  function editor(path: string, cookie = maker, method = "GET", data?: unknown) {
    return worker.fetch(new Request(origin + base + path, {
      method, body: JSON.stringify(data),
      headers: { Cookie: cookie, Origin: origin, "Content-Type": "application/json" },
    }), app);
  }
  const shop = "https://loom.shops.localhost";
  const buyer = (path: string) => worker.fetch(new Request(shop + path), app);
  const piece = "/products/winter-scarf";
  expect((await editor("/edit")).status).toBe(200);
  const { draft } = await (await editor("/api/draft")).json<{ draft: { revision: number | null; content: ShopContent } }>();
  expect(draft.revision).toBeNull();
  const upload = await worker.fetch(new Request(origin + base + "/api/media", {
    method: "POST", headers: { Cookie: maker, Origin: origin, "Content-Type": "image/jpeg" },
    body: new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...new Array(128).fill(0)]),
  }), app);
  expect(upload.status).toBe(201);
  const { id } = await upload.json<{ id: string }>();
  draft.content.theme.layout = "journal";
  draft.content.profile.contactUrl = "weaver@example.com";
  draft.content.products.push({
    slug: "", title: "Winter Scarf", description: "Soft wool", photos: [{ id, alt: "Woven wool" }],
    price: { amountMinor: 7800, currency: "USD" }, availability: "available",
  });
  draft.content.posts.push({ slug: "", title: "First snow", body: "Back at the loom." });
  const save = () => editor("/api/draft", maker, "PUT", draft);
  const publish = (cookie: string) => editor("/api/publish", cookie, "POST", { revision: draft.revision });
  async function saveDraft() {
    const saved = await save();
    expect(saved.status, await saved.clone().text()).toBe(200);
    Object.assign(draft, await saved.json());
  }
  await saveDraft();
  const preview = await (await editor("/preview")).text();
  expect(preview).toContain("Winter Scarf");
  expect(preview).toContain('href="mailto:weaver@example.com"');
  expect((await editor("/preview", other)).status).toBe(404);
  expect((await publish(other)).status).toBe(404);
  expect((await buyer(piece)).status).toBe(404);
  expect((await buyer("/media/" + id)).status).toBe(404);
  expect((await publish(maker)).status).toBe(200);
  expect(await (await buyer("/posts/first-snow")).text()).toContain("Back at the loom.");
  expect((await buyer("/media/" + id)).status).toBe(200);
  const page = await (await buyer(piece)).text();
  expect(page).toContain("Ask about this piece");
  expect(page).toContain("$78.00");
  expect(page).toContain("mailto:weaver@example.com?subject=About%20%22Winter%20Scarf%22");
  draft.content.products[0].availability = "sold";
  await saveDraft();
  expect(await (await buyer(piece)).text()).toContain("Available");
  expect((await publish(maker)).status).toBe(200);
  expect(await (await buyer(piece)).text()).toContain("Sold");
});

test("dashboard forms preserve same-origin POSTs while rejecting opaque origins", async () => {
  const page = await visit("/");
  expect(page.headers.get("Referrer-Policy")).toBe("same-origin");
  expect((await visit("/auth/google/start", "", "", "null")).status).toBe(403);
  expect((await visit("/auth/google/start", "", "", origin)).status).toBe(303);
});

test("provider redirects fail closed during token exchange and profile lookup", async () => {
  for (const step of ["token", "profile"]) {
    const flow = await start("google");
    const network = vi.fn();
    if (step === "profile") network.mockResolvedValueOnce(Response.json({ access_token: "fictional" }));
    network.mockResolvedValueOnce(Response.redirect("https://other.example/"));
    vi.stubGlobal("fetch", network);
    const response = await visit(flow.path, flow.cookies);
    expect(response.status).toBe(400);
    expect(response.headers.has("Set-Cookie")).toBe(false);
    expect(network).toHaveBeenCalledTimes(step === "token" ? 1 : 2);
    checkProviderRequests(network.mock.calls);
  }
});
