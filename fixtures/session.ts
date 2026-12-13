import type { CurrentUser, User } from "../src/contracts";

export const fixtureSessionCookie = "maker_fixture_user";

function cookie(request: Request, name: string): string | null {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

// Local stand-in for the 3A session: trusts a cookie naming a fixture user. Never wire it outside local development.
export class FixtureCurrentUser implements CurrentUser {
  constructor(private readonly db: D1Database, private readonly mainHost: string) {}

  async resolve(request: Request): Promise<User | null> {
    if (new URL(request.url).hostname !== this.mainHost) return null;
    const userId = cookie(request, fixtureSessionCookie);
    if (!userId) return null;
    return this.db.prepare("SELECT id, display_name AS displayName FROM users WHERE id = ?1")
      .bind(userId).first<User>();
  }

  signIn(request: Request): Response {
    const url = new URL(request.url);
    const user = url.searchParams.get("user") ?? "";
    const next = url.searchParams.get("next") ?? "/";
    const location = next.startsWith("/") && !next.startsWith("//") ? next : "/";
    return new Response(null, {
      status: 303,
      headers: {
        Location: location,
        "Set-Cookie": `${fixtureSessionCookie}=${encodeURIComponent(user)}; Path=/; HttpOnly; SameSite=Lax`,
        "Cache-Control": "no-store",
      },
    });
  }
}

export function fixtureSessionsEnabled(env: { FIXTURE_SESSIONS?: string; MAIN_HOST: string }): boolean {
  return env.FIXTURE_SESSIONS === "enabled" && (env.MAIN_HOST === "localhost" || env.MAIN_HOST.endsWith(".localhost"));
}
