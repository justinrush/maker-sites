import { FakeHostnameProvisioner } from "../fixtures/provisioner";
import { Sessions, enabled, redirect, type Actor, type DashboardEnv } from "./auth";
import { CloudflareDomains, Requests, type ProvisionEnv } from "./requests";
import type { HostnameProvisioner } from "./contracts";

export type AppEnv = DashboardEnv & ProvisionEnv;

function escape(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function action(path: string, label: string, fields = "") {
  return `<form method="post" action="${path}">${fields}<button>${label}</button></form>`;
}

function page(content: string, status = 200) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <title>Maker Sites</title><style>
    *{box-sizing:border-box}body{font:17px/1.5 system-ui;background:#faf6ee;color:#203f37;
    margin:0 auto;padding:24px 18px;max-width:38rem;overflow-wrap:anywhere}
    header{letter-spacing:.15em;text-transform:uppercase;font-weight:bold;border-bottom:1px solid #bbb;padding-bottom:12px}
    h1,h2{font:normal 2rem Georgia,serif}h1{font-size:2.5rem}article{padding:16px;background:white;
    border:1px solid #dedacf;border-radius:12px;margin:12px 0}
    input,button{font:inherit;display:block;padding:12px;border-radius:8px;width:100%;margin:8px 0}
    input{border:1px solid #667}button{cursor:pointer;border:none;background:#195445;color:white;font-weight:600}
    a{color:inherit}small{display:block;color:#58635b}
    </style><header>Maker Sites</header><main>${content}</main></html>`,
    { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

interface Row {
  id: string;
  maker: string;
  slug: string;
  status: string;
  reason: string | null;
  site: string | null;
  setup: string | null;
  hostname: string | null;
}

async function home(env: AppEnv, actor: Actor | null) {
  const buttons = (["google", "facebook"] as const).filter(p => enabled(env, p))
    .map(p => action("/auth/" + p + (actor ? "/link" : "/start"),
      (actor ? "Link " : "Continue with ") + (p === "google" ? "Google" : "Facebook"))).join("");
  if (!actor) return page(`<h1>Open your shop</h1><p>Sign in to request a shop address or check on your request.</p>
    ${buttons || "<p>Sign-in hasn’t been configured yet.</p>"}`);

  async function cards(review: boolean) {
    const query = env.DB.prepare(`SELECT r.id,u.display_name maker,r.desired_slug slug,r.status,
      r.decision_reason reason,s.id site,h.status setup,h.hostname
      FROM site_requests r JOIN users u ON u.id=r.requesting_user_id
      LEFT JOIN sites s ON s.request_id=r.id LEFT JOIN hostnames h ON h.site_id=s.id
      WHERE ${review ? "r.status='pending' OR h.status IN ('pending','failed')" : "r.requesting_user_id=?"}
      ORDER BY r.rowid DESC`);
    const rows = await (review ? query : query.bind(actor!.id)).all<Row>();
    return rows.results.map(row => {
      const address = escape(row.hostname ?? row.slug + "." + env.SHOP_SUFFIX);
      const decision = "/review/" + encodeURIComponent(row.id);
      const retry = row.site && row.setup !== "ready";
      return `<article>${review ? "<small>" + escape(row.maker) + "</small>" : ""}
        <strong>${address}</strong><p>Request: ${row.status}${row.reason ? " · " + escape(row.reason) : ""}
        ${row.setup ? "<br>Address setup: " + row.setup : ""}</p>
        ${!review && row.site ? '<p><a href="/sites/' + encodeURIComponent(row.site) + '/edit">Edit shop</a></p>' : ""}
        ${retry ? action("/retry/" + encodeURIComponent(row.site!), "Retry setup") : ""}
        ${review && row.status === "pending" ? action(decision + "/approve", "Approve") +
          action(decision + "/decline", "Decline", '<label>Reason (optional)<input name="reason" maxlength="240"></label>') : ""}
      </article>`;
    }).join("") || "<p>No requests yet.</p>";
  }

  const linked = await env.DB.prepare("SELECT DISTINCT provider FROM provider_identities WHERE user_id=?")
    .bind(actor.id).all<{provider: string}>();
  return page(`<h1>Hello, ${escape(actor.displayName)}</h1>
    ${actor.operator ? "<h2>Operator review</h2>" + await cards(true) : ""}
    <h2>Your shops</h2>${await cards(false)}
    <h2>Request a shop</h2>${action("/requests", "Request address",
      `<label>Shop address<input required name="slug" autocapitalize="none" maxlength="63" placeholder="fern-and-spindle"></label>
      <small>Ends in .${escape(env.SHOP_SUFFIX)}. Use letters, numbers and hyphens.</small>`)}
    <h2>Account</h2><p>Connected: ${linked.results.map(r => r.provider).join(", ")}</p>
    ${buttons}${action("/logout", "Sign out")}`);
}

async function route(request: Request, env: AppEnv, provisioner: HostnameProvisioner) {
  const { pathname, origin } = new URL(request.url);
  const post = request.method === "POST";
  if (origin !== "https://" + env.MAIN_HOST &&
      !(env.MAIN_HOST === "dashboard.localhost" && pathname === "/" && !post)) {
    return new Response("HTTPS required", { status: 403 });
  }
  if (post && request.headers.get("Origin") !== origin) return new Response("Forbidden", { status: 403 });
  if (!post && !["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
  const sessions = new Sessions(env);
  const actor = await sessions.resolve(request);
  if (pathname === "/" && !post) return home(env, actor);
  const auth = pathname.match(/^\/auth\/(google|facebook)\/(start|link|callback)$/);
  if (auth) {
    const provider = auth[1] as "google" | "facebook";
    if (!enabled(env, provider)) return new Response("Unavailable", { status: 503 });
    if (request.method === "GET" && auth[2] === "callback") return sessions.finish(request, provider, actor);
    if (post && auth[2] === (actor ? "link" : "start")) return sessions.start(provider, actor);
    return new Response("Invalid sign-in action", { status: 403 });
  }
  if (!post) return new Response("Not found", { status: 404 });
  if (!actor) return new Response("Sign in first", { status: 401 });
  if (pathname === "/logout") return sessions.logout(actor);
  const requests = new Requests(env, provisioner);
  const field = async (key: string) => new URLSearchParams(await request.text()).get(key)?.trim() ?? "";
  if (pathname === "/requests") {
    if (await requests.submit(actor.id, (await field("slug")).toLowerCase())) return redirect();
    return page('<p>That address is invalid or unavailable.</p><a href="/">Choose another address</a>', 409);
  }
  const review = pathname.match(/^\/review\/([\w-]+)\/(approve|decline)$/);
  if (review) {
    if (!actor.operator) return new Response("Forbidden", { status: 403 });
    if (review[2] === "approve" ? await requests.approve(review[1]) :
        await requests.decline(review[1], await field("reason"))) return redirect();
    return page('<p>Request unavailable.</p><a href="/">Refresh requests</a>', 409);
  }
  const retry = pathname.match(/^\/retry\/([\w-]+)$/);
  if (retry && await requests.retry(retry[1], actor.operator ? undefined : actor.id)) return redirect();
  return new Response("Not found", { status: 404 });
}

export async function dashboard(request: Request, env: AppEnv, provisioner?: HostnameProvisioner) {
  const local = env.MAIN_HOST === "dashboard.localhost" && env.SHOP_SUFFIX === "shops.localhost";
  const response = await route(request, env, provisioner ??
    (local ? new FakeHostnameProvisioner() : new CloudflareDomains(env)));
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "same-origin");
  response.headers.set("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
  return request.method === "HEAD" ? new Response(null, response) : response;
}
