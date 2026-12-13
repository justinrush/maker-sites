import type { ShopContent, ShopSnapshot } from "../contracts";

export interface SiteStatus {
  hostname: string | null;
  hostnameReady: boolean;
  published: ShopSnapshot | null;
}

// Callers verify site ownership first.
export class D1SiteStatus {
  constructor(private readonly db: D1Database) {}

  async read(siteId: string): Promise<SiteStatus> {
    const row = await this.db.prepare(`
      SELECT h.hostname, h.status, p.revision, p.content
      FROM sites AS s
      LEFT JOIN hostnames AS h ON h.site_id = s.id
      LEFT JOIN publications AS p ON p.site_id = s.id
      WHERE s.id = ?1
    `).bind(siteId).first<{ hostname: string | null; status: string | null; revision: number | null; content: string | null }>();

    return {
      hostname: row?.hostname ?? null,
      hostnameReady: row?.status === "ready",
      published: row?.revision != null && row.content != null
        ? { revision: row.revision, content: JSON.parse(row.content) as ShopContent }
        : null,
    };
  }
}
