import { dashboard, type AppEnv } from "./dashboard";
import { D1ShopStore } from "./store";

export default {
  async fetch(request, env): Promise<Response> {
    const { hostname, pathname } = new URL(request.url);
    if (hostname === env.MAIN_HOST) return dashboard(request, env);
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
} satisfies ExportedHandler<AppEnv>;
