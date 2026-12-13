import { FixtureCurrentUser, fixtureSessionsEnabled } from "../fixtures/session";
import { Sessions } from "./auth";
import { dashboard, type AppEnv } from "./dashboard";
import { R2MediaLibrary } from "./editor/media";
import { EditorRoutes } from "./editor/routes";
import { D1SiteStatus } from "./editor/status";
import { D1ShopStore } from "./store";

type WorkerEnv = AppEnv & { FIXTURE_SESSIONS?: string };

async function editor(request: Request, env: WorkerEnv): Promise<Response | null> {
  const fixtures = fixtureSessionsEnabled(env) ? new FixtureCurrentUser(env.DB, env.MAIN_HOST) : null;
  if (fixtures && new URL(request.url).pathname === "/dev/sign-in") return fixtures.signIn(request);
  const store = new D1ShopStore(env.DB);
  return new EditorRoutes({
    session: fixtures ?? new Sessions(env),
    sites: store,
    drafts: store,
    status: new D1SiteStatus(env.DB),
    media: new R2MediaLibrary(env.DB, env.MEDIA),
  }).handle(request);
}

export default {
  async fetch(request, env): Promise<Response> {
    const { hostname, pathname } = new URL(request.url);
    if (hostname === env.MAIN_HOST) return await editor(request, env) ?? dashboard(request, env);
    const head = request.method === "HEAD";
    if (pathname !== "/") return new Response(head ? null : "Not found", { status: 404 });

    const shop = await new D1ShopStore(env.DB).readPublished(hostname);
    if (!shop) return new Response(head ? null : "Not found", { status: 404 });

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const body = JSON.stringify(shop);
    return new Response(head ? null : body, {
      headers: { "Content-Type": "application/json; charset=utf-8" },
    });
  },
} satisfies ExportedHandler<WorkerEnv>;
