import { FixtureCurrentUser, fixtureSessionsEnabled } from "../fixtures/session";
import { Sessions } from "./auth";
import { dashboard, type AppEnv } from "./dashboard";
import { R2MediaLibrary } from "./editor/media";
import { EditorRoutes } from "./editor/routes";
import { D1SiteStatus } from "./editor/status";
import { PublicSite } from "./public/site";
import { D1ShopStore } from "./store";

type WorkerEnv = AppEnv & { FIXTURE_SESSIONS?: string; APP_REVISION?: string };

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

// Without a deployed revision, a per-isolate ID keeps local edits from being served out of the cache.
let isolateVersion: string | undefined;

function renderVersion(env: WorkerEnv): string {
  return env.APP_REVISION || (isolateVersion ??= `local-${crypto.randomUUID()}`);
}

export default {
  async fetch(request, env): Promise<Response> {
    const { hostname } = new URL(request.url);
    if (hostname === env.MAIN_HOST) return await editor(request, env) ?? dashboard(request, env);

    return new PublicSite({
      reads: new D1ShopStore(env.DB),
      media: env.MEDIA,
      cache: caches.default,
      version: renderVersion(env),
    }).fetch(request);
  },
} satisfies ExportedHandler<WorkerEnv>;
