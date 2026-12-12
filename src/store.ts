import type {
  DraftWriteResult, IdentityLookup, OwnedSite, ProviderIdentity, PublishedShop, Publishing,
  PublishResult, PublicReads, ShopContent, ShopSnapshot, SiteOwnership, User,
} from "./contracts";

interface SnapshotRow {
  revision: number;
  content: string;
}

function decodeSnapshot(row: SnapshotRow): ShopSnapshot {
  return { revision: row.revision, content: JSON.parse(row.content) as ShopContent };
}

export class D1ShopStore implements IdentityLookup, SiteOwnership, Publishing, PublicReads {
  constructor(private readonly db: D1Database) {}

  findUser({ provider, subject }: ProviderIdentity): Promise<User | null> {
    return this.db.prepare(`
      SELECT u.id, u.display_name AS displayName
      FROM provider_identities AS i
      JOIN users AS u ON u.id = i.user_id
      WHERE i.provider = ?1 AND i.subject = ?2
    `).bind(provider, subject).first<User>();
  }

  findOwnedSite(userId: string, siteId: string): Promise<OwnedSite | null> {
    return this.db.prepare(`
      SELECT id, slug FROM sites WHERE id = ?1 AND owner_id = ?2
    `).bind(siteId, userId).first<OwnedSite>();
  }

  async readDraft(userId: string, siteId: string): Promise<ShopSnapshot | null> {
    const row = await this.db.prepare(`
      SELECT d.revision, d.content FROM drafts AS d
      JOIN sites AS s ON s.id = d.site_id
      WHERE s.id = ?1 AND s.owner_id = ?2
    `).bind(siteId, userId).first<SnapshotRow>();
    return row && decodeSnapshot(row);
  }

  async saveDraft(
    userId: string, siteId: string, expectedRevision: number | null, content: ShopContent,
  ): Promise<DraftWriteResult> {
    const row = await this.db.prepare(`
      INSERT INTO drafts (site_id, revision, content)
      SELECT s.id, coalesce(d.revision, 0) + 1, ?4
      FROM sites AS s LEFT JOIN drafts AS d ON d.site_id = s.id
      WHERE s.id = ?1 AND s.owner_id = ?2 AND d.revision IS ?3
      ON CONFLICT(site_id) DO UPDATE SET revision = excluded.revision, content = excluded.content
      RETURNING revision
    `).bind(siteId, userId, expectedRevision, JSON.stringify(content)).first<{ revision: number }>();

    if (row) return { status: "saved", revision: row.revision };
    const owned = await this.findOwnedSite(userId, siteId);
    return { status: owned ? "conflict" : "not-found" };
  }

  async publish(userId: string, siteId: string, draftRevision: number): Promise<PublishResult> {
    const row = await this.db.prepare(`
      INSERT INTO publications (site_id, revision, content)
      SELECT s.id, d.revision, d.content FROM sites AS s
      JOIN drafts AS d ON d.site_id = s.id
      WHERE s.id = ?1 AND s.owner_id = ?2 AND d.revision = ?3
      ON CONFLICT(site_id) DO UPDATE SET revision = excluded.revision, content = excluded.content
      RETURNING revision
    `).bind(siteId, userId, draftRevision).first<{ revision: number }>();

    if (row) return { status: "published", revision: row.revision };
    const owned = await this.findOwnedSite(userId, siteId);
    return { status: owned ? "conflict" : "not-found" };
  }

  async readPublished(hostname: string): Promise<PublishedShop | null> {
    const host = hostname.toLowerCase();
    const row = await this.db.prepare(`
      SELECT h.site_id AS siteId, p.revision, p.content
      FROM hostnames AS h
      JOIN publications AS p ON p.site_id = h.site_id
      WHERE h.hostname = ?1 AND h.status = 'ready'
    `).bind(host).first<SnapshotRow & { siteId: string }>();
    return row && { siteId: row.siteId, hostname: host, ...decodeSnapshot(row) };
  }
}
