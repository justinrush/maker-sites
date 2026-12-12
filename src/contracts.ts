export interface User {
  id: string;
  displayName: string;
}

export type IdentityProvider = "google" | "facebook" | "instagram";

export interface ProviderIdentity {
  provider: IdentityProvider;
  subject: string;
}

export interface IdentityLookup {
  findUser(identity: ProviderIdentity): Promise<User | null>;
}

export interface CurrentUser {
  // Implementations must validate the session and restrict it to the main host.
  resolve(request: Request): Promise<User | null>;
}

export interface OwnedSite {
  id: string;
  slug: string;
}

export interface SiteOwnership {
  // Actor IDs come from a verified session.
  findOwnedSite(userId: string, siteId: string): Promise<OwnedSite | null>;
}

export interface HostnameTarget {
  siteId: string;
  hostname: string;
}

export type HostnameStatus =
  | { state: "pending" | "ready" }
  | { state: "failed"; reason: string };

export interface HostnameProvisioner {
  // Retry with the same target until ready. Ready includes HTTPS readiness.
  provision(target: HostnameTarget): Promise<HostnameStatus>;
}

export interface ImageReference {
  id: string;
  alt: string;
}

export interface Product {
  // The slug is assigned once and survives changes to the title or availability.
  slug: string;
  title: string;
  description: string;
  price: { amountMinor: number; currency: string };
  availability: "available" | "sold";
  photos: ImageReference[];
}

export interface Post {
  slug: string;
  title: string;
  body: string;
  photo?: ImageReference;
}

export interface ShopContent {
  profile: {
    name: string;
    introduction: string;
    contactUrl: string;
    cover?: ImageReference;
  };
  theme: {
    layout: "gallery" | "journal";
    palette: "fern" | "clay";
    typography: "serif" | "sans";
    sections: ("gallery" | "journal")[];
  };
  products: Product[];
  posts: Post[];
}

export interface ShopSnapshot {
  revision: number;
  content: ShopContent;
}

export type DraftWriteResult =
  | { status: "saved"; revision: number }
  | { status: "not-found" | "conflict" };

export type PublishResult =
  | { status: "published"; revision: number }
  | { status: "not-found" | "conflict" };

export interface Publishing {
  readDraft(userId: string, siteId: string): Promise<ShopSnapshot | null>;
  // Pass null when creating the first draft. A stale revision returns a conflict.
  saveDraft(
    userId: string, siteId: string, expectedRevision: number | null, content: ShopContent,
  ): Promise<DraftWriteResult>;
  publish(userId: string, siteId: string, draftRevision: number): Promise<PublishResult>;
}

export interface PublishedShop extends ShopSnapshot {
  siteId: string;
  hostname: string;
}

export interface PublicReads {
  readPublished(hostname: string): Promise<PublishedShop | null>;
}

export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  MAIN_HOST: string;
  SHOP_SUFFIX: string;
}
