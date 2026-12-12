import type { Env } from "./contracts";
import { D1ShopStore } from "./store";

export default {
  async fetch(request, env): Promise<Response> {
    const { hostname, pathname } = new URL(request.url);
    const head = request.method === "HEAD";
    if (pathname !== "/") return new Response(head ? null : "Not found", { status: 404 });

    const mainHost = hostname === env.MAIN_HOST;
    const shop = mainHost ? null : await new D1ShopStore(env.DB).readPublished(hostname);
    if (!mainHost && !shop) return new Response(head ? null : "Not found", { status: 404 });

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const body = shop ? JSON.stringify(shop) : "Maker Sites";
    return new Response(head ? null : body, {
      headers: { "Content-Type": shop ? "application/json; charset=utf-8" : "text/plain; charset=utf-8" },
    });
  },
} satisfies ExportedHandler<Env>;
