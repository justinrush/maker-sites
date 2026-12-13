import type { Env, HostnameProvisioner, HostnameStatus, HostnameTarget } from "./contracts";

export interface ProvisionEnv extends Env {
  CF_ACCOUNT_ID?: string;
  CF_ZONE_ID?: string;
  WORKER_NAME?: string;
  PROVISIONER_API_TOKEN?: string;
}

interface Domain {
  hostname: string;
  service: string;
  zone_id: string;
  enabled?: boolean;
}
interface Pack { status: string; hosts: string[] }

export class CloudflareDomains implements HostnameProvisioner {
  constructor(private env: ProvisionEnv) {}

  private async api<T>(path: string, body?: object) {
    const response = await fetch("https://api.cloudflare.com/client/v4/" + path, {
      method: body ? "PUT" : "GET",
      headers: {
        Authorization: "Bearer " + this.env.PROVISIONER_API_TOKEN,
        "Content-Type": "application/json",
      },
      body: body && JSON.stringify(body),
      redirect: "manual",
    });
    if (!response.ok) throw new Error("Domain API unavailable");
    const data = await response.json<{
      success: boolean;
      result: T;
      result_info?: { page: number; total_pages: number };
    }>();
    if (!data.success || !data.result) throw new Error("Domain API rejected request");
    return data;
  }

  private async find<T>(path: string, matches: (item: T) => boolean) {
    for (let page = 1; ; page++) {
      const separator = path.includes("?") ? "&" : "?";
      const data = await this.api<T[]>(path + separator + "page=" + page);
      const found = data.result.find(matches);
      if (found || page >= (data.result_info?.total_pages ?? 1)) return found;
      if (data.result_info?.page !== page) throw new Error("Unexpected domain API pagination");
    }
  }

  async provision({ hostname }: HostnameTarget): Promise<HostnameStatus> {
    const { CF_ACCOUNT_ID: account, CF_ZONE_ID: zone, WORKER_NAME: service, PROVISIONER_API_TOKEN } = this.env;
    if (!account || !zone || !service || !PROVISIONER_API_TOKEN) {
      return { state: "failed", reason: "Provisioning is not configured" };
    }
    const path = "accounts/" + account + "/workers/domains";
    const existing = await this.find<Domain>(path, d => d.hostname === hostname);
    if (!existing) {
      await this.api(path, { hostname, service, zone_id: zone, environment: "production" });
      return { state: "pending" };
    }
    if (existing.service !== service || existing.zone_id !== zone || existing.enabled === false) {
      return { state: "failed", reason: "Check the existing domain assignment" };
    }
    // Internal Worker routing alone cannot establish that a browser has a valid certificate.
    const packs = "zones/" + zone + "/ssl/certificate_packs";
    const wildcard = "*." + this.env.SHOP_SUFFIX;
    const active = await this.find<Pack>(packs, p => p.status === "active" &&
      (p.hosts.includes(hostname) || p.hosts.includes(wildcard)));
    return { state: active ? "ready" : "pending" };
  }
}

export class Requests {
  constructor(private env: Env, private provisioner: HostnameProvisioner) {}

  async submit(owner: string, slug: string) {
    const hostname = slug + "." + this.env.SHOP_SUFFIX;
    if (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug) ||
        slug === "probe" || slug.startsWith("xn--") || hostname === this.env.MAIN_HOST ||
        hostname.length > 253) return false;
    return !!await this.env.DB.prepare(`
      INSERT INTO site_requests(id,requesting_user_id,desired_slug)
      SELECT ?1,?2,?3 WHERE NOT EXISTS (SELECT 1 FROM sites WHERE slug=?3)
        AND NOT EXISTS (SELECT 1 FROM site_requests WHERE desired_slug=?3 AND status='pending')
        AND NOT EXISTS (SELECT 1 FROM hostnames WHERE hostname=?4)
      RETURNING id`).bind(crypto.randomUUID(), owner, slug, hostname).first();
  }

  async decline(id: string, reason: string) {
    return !!await this.env.DB.prepare(`
      UPDATE site_requests SET status='declined', decision_reason=?
      WHERE id=? AND status='pending' RETURNING id`).bind(reason.slice(0, 240), id).first();
  }

  async approve(id: string) {
    const db = this.env.DB;
    // D1 batches are transactional. Only the winning pending request creates a mapping.
    const [, , created] = await db.batch([
      db.prepare(`INSERT INTO sites(id,request_id,owner_id,slug)
        SELECT ?, id, requesting_user_id, desired_slug FROM site_requests
        WHERE id=? AND status='pending' AND desired_slug!='probe'
          AND desired_slug || '.' || ? != ?
        ON CONFLICT DO NOTHING`).bind(crypto.randomUUID(), id, this.env.SHOP_SUFFIX, this.env.MAIN_HOST),
      db.prepare(`INSERT INTO hostnames(hostname,site_id)
        SELECT slug || '.' || ?, id FROM sites WHERE request_id=?
        ON CONFLICT(site_id) DO NOTHING`).bind(this.env.SHOP_SUFFIX, id),
      db.prepare(`UPDATE site_requests SET status='approved'
        WHERE id=?1 AND status='pending' AND EXISTS (SELECT 1 FROM sites WHERE request_id=?1)
        RETURNING id`).bind(id),
    ]);
    const site = await db.prepare("SELECT id FROM sites WHERE request_id=?").bind(id).first<{id: string}>();
    if (site && created.results.length) await this.retry(site.id);
    return site;
  }

  async retry(siteId: string, owner?: string) {
    const db = this.env.DB;
    const target = await db.prepare(`
      SELECT h.site_id AS siteId, h.hostname FROM hostnames h JOIN sites s ON s.id=h.site_id
      WHERE s.id=?1 AND (?2 IS NULL OR s.owner_id=?2) AND h.status!='ready'
    `).bind(siteId, owner ?? null).first<HostnameTarget>();
    if (!target) return false;
    let result: HostnameStatus;
    try {
      result = await this.provisioner.provision(target);
    } catch {
      result = { state: "failed", reason: "Setup interrupted. Please retry." };
    }
    await db.prepare(`UPDATE hostnames SET status=?, failure_reason=?
      WHERE site_id=? AND hostname=? AND status!='ready'`)
      .bind(result.state, result.state === "failed" ? result.reason : null, siteId, target.hostname).run();
    return true;
  }
}
