import type { CurrentUser, Env, ProviderIdentity, User } from "./contracts";
import { D1ShopStore } from "./store";

export interface DashboardEnv extends Env {
  SESSION_SECRET?: string;
  OPERATOR_IDENTITY?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  FACEBOOK_APP_ID?: string;
  FACEBOOK_APP_SECRET?: string;
}

type Provider = "google" | "facebook";
export interface Actor extends User {
  operator: boolean;
  digest: string;
}

function settings(env: DashboardEnv, provider: Provider) {
  return provider === "google" ? {
    id: env.GOOGLE_CLIENT_ID, secret: env.GOOGLE_CLIENT_SECRET,
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    profile: "https://openidconnect.googleapis.com/v1/userinfo",
    scope: "openid profile",
  } : {
    id: env.FACEBOOK_APP_ID, secret: env.FACEBOOK_APP_SECRET,
    authorize: "https://www.facebook.com/v25.0/dialog/oauth",
    token: "https://graph.facebook.com/v25.0/oauth/access_token",
    profile: "https://graph.facebook.com/v25.0/me?fields=id,name",
    scope: "public_profile",
  };
}

export function enabled(env: DashboardEnv, provider: Provider) {
  const config = settings(env, provider);
  return Boolean(env.SESSION_SECRET && config.id && config.secret);
}

const encode = (value: string) => new TextEncoder().encode(value);
function base64url(value: ArrayBuffer) {
  return btoa(String.fromCharCode(...new Uint8Array(value)))
    .replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)).buffer);

function cookie(request: Request, name: string) {
  return request.headers.get("Cookie")?.split(/;\s*/).find(c => c.startsWith(name + "="))?.slice(name.length + 1);
}

export function redirect(location = "/") {
  return new Response(null, { status: 303, headers: { Location: location } });
}

function setCookie(response: Response, name: string, value: string, age: number) {
  response.headers.append("Set-Cookie",
    name + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=" + age);
  return response;
}

const session = "__Host-maker";
const browser = "__Host-flow";

export class Sessions implements CurrentUser {
  constructor(private env: DashboardEnv) {}

  private async digest(token: string) {
    const key = await crypto.subtle.importKey("raw", encode(this.env.SESSION_SECRET!),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    return base64url(await crypto.subtle.sign("HMAC", key, encode(token)));
  }

  async resolve(request: Request): Promise<Actor | null> {
    const url = new URL(request.url);
    const token = cookie(request, session);
    if (!token || !this.env.SESSION_SECRET || url.origin !== "https://" + this.env.MAIN_HOST) return null;
    const digest = await this.digest(token);
    const identity = await this.env.DB.prepare(`
      SELECT provider, subject FROM dashboard_sessions WHERE digest=? AND expires>unixepoch()
    `).bind(digest).first<ProviderIdentity>();
    if (!identity) return null;
    const user = await new D1ShopStore(this.env.DB).findUser(identity);
    if (!user) return null;
    const operator = this.env.OPERATOR_IDENTITY === identity.provider + ":" + identity.subject;
    return { ...user, digest, operator };
  }

  async logout(actor: Actor) {
    await this.env.DB.prepare("DELETE FROM dashboard_sessions WHERE digest=?").bind(actor.digest).run();
    return setCookie(redirect(), session, "", 0);
  }

  async start(provider: Provider, actor: Actor | null) {
    const config = settings(this.env, provider);
    const state = random(), nonce = random(), verifier = random();
    const db = this.env.DB;
    await db.batch([
      db.prepare("DELETE FROM dashboard_sessions WHERE expires<=unixepoch()"),
      db.prepare("DELETE FROM oauth_flows WHERE expires<=unixepoch()"),
      db.prepare(`INSERT INTO oauth_flows
        (state,browser_digest,provider,linking_session,verifier,expires)
        VALUES (?,?,?,?,?,unixepoch()+600)`)
        .bind(state, await this.digest(nonce), provider, actor?.digest ?? null, verifier),
    ]);
    const params = new URLSearchParams({
      client_id: config.id!, response_type: "code", scope: config.scope, state,
      redirect_uri: this.callback(provider),
    });
    if (provider === "google") {
      params.set("code_challenge_method", "S256");
      params.set("code_challenge", base64url(await crypto.subtle.digest("SHA-256", encode(verifier))));
    }
    return setCookie(redirect(config.authorize + "?" + params), browser, nonce, 600);
  }

  private callback(provider: Provider) {
    return "https://" + this.env.MAIN_HOST + "/auth/" + provider + "/callback";
  }

  async finish(request: Request, provider: Provider, actor: Actor | null) {
    const params = new URL(request.url).searchParams;
    const nonce = cookie(request, browser);
    const invalid = () => new Response("Sign-in expired or cancelled. Start again.", { status: 400 });
    if (!nonce) return invalid();
    const db = this.env.DB;
    const flow = await db.prepare(`
      DELETE FROM oauth_flows WHERE state=? AND browser_digest=? AND provider=?
        AND linking_session IS ? AND expires>unixepoch() RETURNING verifier
    `).bind(params.get("state"), await this.digest(nonce), provider, actor?.digest ?? null)
      .first<{ verifier: string }>();
    const code = params.get("code");
    if (!flow || !code || params.has("error")) return invalid();

    const config = settings(this.env, provider);
    const body = new URLSearchParams({
      code, grant_type: "authorization_code", client_id: config.id!, client_secret: config.secret!,
      redirect_uri: this.callback(provider),
    });
    if (provider === "google") body.set("code_verifier", flow.verifier);
    let subject: string, name: string;
    try {
      const exchange = await fetch(config.token, { method: "POST", body, redirect: "manual" });
      if (!exchange.ok) return invalid();
      const { access_token } = await exchange.json<{ access_token: string }>();
      if (!access_token || typeof access_token !== "string") return invalid();
      const profile = await fetch(config.profile, {
        headers: { Authorization: "Bearer " + access_token }, redirect: "manual",
      });
      if (!profile.ok) return invalid();
      const data = await profile.json<Record<string, string>>();
      subject = provider === "google" ? data.sub : data.id;
      if (typeof subject !== "string" || !subject) return invalid();
      name = typeof data.name === "string" ? data.name.slice(0, 100) : "Maker";
    } catch {
      return invalid();
    }

    if (actor) {
      // Recheck the initiating session after the network round trip. Never move an identity.
      await db.prepare(`INSERT INTO provider_identities(provider,subject,user_id)
        SELECT ?,?,? WHERE EXISTS (SELECT 1 FROM dashboard_sessions WHERE digest=? AND expires>unixepoch())
        ON CONFLICT DO NOTHING`).bind(provider, subject, actor.id, actor.digest).run();
      const owner = await new D1ShopStore(db).findUser({ provider, subject });
      if (owner?.id !== actor.id) return new Response("Unable to link this account.", { status: 409 });
      return setCookie(redirect(), browser, "", 0);
    }

    const id = crypto.randomUUID(), token = random();
    await db.batch([
      db.prepare(`INSERT INTO users(id,display_name) SELECT ?,? WHERE NOT EXISTS
        (SELECT 1 FROM provider_identities WHERE provider=? AND subject=?)`).bind(id, name, provider, subject),
      db.prepare(`INSERT INTO provider_identities(provider,subject,user_id)
        VALUES (?,?,?) ON CONFLICT DO NOTHING`).bind(provider, subject, id),
      db.prepare(`INSERT INTO dashboard_sessions(digest,provider,subject,expires)
        VALUES (?,?,?,unixepoch()+86400)`).bind(await this.digest(token), provider, subject),
    ]);
    return setCookie(setCookie(redirect(), browser, "", 0), session, token, 86400);
  }
}
