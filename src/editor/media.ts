export interface MediaLimits {
  imageBytes: number;
  siteBytes: number;
}

export const defaultMediaLimits: MediaLimits = {
  imageBytes: 1024 * 1024,
  siteBytes: 50 * 1024 * 1024,
};

export type ImageType = "image/jpeg" | "image/png" | "image/webp";

export type UploadResult =
  | { status: "stored"; id: string; bytes: number; contentType: ImageType }
  | { status: "too-large"; limit: number }
  | { status: "quota-exceeded"; limit: number }
  | { status: "unsupported-type" };

export interface StoredImage {
  body: ReadableStream;
  contentType: string;
  size: number;
}

export function sniffImageType(bytes: Uint8Array): ImageType | null {
  const starts = (signature: number[], offset = 0) => signature.every((byte, n) => bytes[offset + n] === byte);
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

// Stops reading once the limit is passed so an oversized body is never buffered whole.
export async function readCapped(body: ReadableStream<Uint8Array>, limit: number): Promise<Uint8Array | null> {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export function mediaKey(siteId: string, imageId: string): string {
  return `${siteId}/${imageId}`;
}

// Callers verify site ownership first. Objects are immutable: replacing a photo uploads a new ID.
export class R2MediaLibrary {
  constructor(
    private readonly db: D1Database,
    private readonly bucket: R2Bucket,
    readonly limits: MediaLimits = defaultMediaLimits,
    private readonly newId: () => string = () => crypto.randomUUID(),
  ) {}

  async upload(siteId: string, body: ReadableStream<Uint8Array> | null, declaredLength: number | null): Promise<UploadResult> {
    if (declaredLength !== null && declaredLength > this.limits.imageBytes) {
      await body?.cancel();
      return { status: "too-large", limit: this.limits.imageBytes };
    }
    if (!body) return { status: "unsupported-type" };

    const bytes = await readCapped(body, this.limits.imageBytes);
    if (!bytes) return { status: "too-large", limit: this.limits.imageBytes };
    const contentType = sniffImageType(bytes);
    if (!contentType) return { status: "unsupported-type" };

    const id = this.newId();
    const reserved = await this.db.prepare(`
      INSERT INTO media (site_id, id, content_type, bytes)
      SELECT ?1, ?2, ?3, ?4
      WHERE (SELECT coalesce(sum(bytes), 0) FROM media WHERE site_id = ?1) + ?4 <= ?5
      RETURNING id
    `).bind(siteId, id, contentType, bytes.byteLength, this.limits.siteBytes).first();
    if (!reserved) return { status: "quota-exceeded", limit: this.limits.siteBytes };

    try {
      await this.bucket.put(mediaKey(siteId, id), bytes, { httpMetadata: { contentType } });
    } catch (error) {
      await this.db.prepare("DELETE FROM media WHERE site_id = ?1 AND id = ?2").bind(siteId, id).run();
      throw error;
    }
    return { status: "stored", id, bytes: bytes.byteLength, contentType };
  }

  async imageIds(siteId: string): Promise<Set<string>> {
    const { results } = await this.db.prepare("SELECT id FROM media WHERE site_id = ?1")
      .bind(siteId).all<{ id: string }>();
    return new Set(results.map((row) => row.id));
  }

  async usage(siteId: string): Promise<number> {
    const row = await this.db.prepare("SELECT coalesce(sum(bytes), 0) AS bytes FROM media WHERE site_id = ?1")
      .bind(siteId).first<{ bytes: number }>();
    return row?.bytes ?? 0;
  }

  async read(siteId: string, imageId: string): Promise<StoredImage | null> {
    const row = await this.db.prepare("SELECT content_type AS contentType FROM media WHERE site_id = ?1 AND id = ?2")
      .bind(siteId, imageId).first<{ contentType: string }>();
    if (!row) return null;
    const object = await this.bucket.get(mediaKey(siteId, imageId));
    return object && { body: object.body, contentType: row.contentType, size: object.size };
  }
}
