import type { ImageReference, Post, Product, ShopContent } from "../contracts";

export const contentLimits = {
  nameLength: 80,
  introductionLength: 500,
  urlLength: 500,
  titleLength: 120,
  descriptionLength: 2000,
  bodyLength: 10000,
  altLength: 300,
  products: 100,
  posts: 200,
  photosPerProduct: 8,
  maxAmountMinor: 100_000_000,
  slugLength: 60,
} as const;

const layouts = ["gallery", "journal"] as const;
const palettes = ["fern", "clay"] as const;
const typographies = ["serif", "sans"] as const;
const sectionNames = ["gallery", "journal"] as const;
const availabilities = ["available", "sold"] as const;
const contactSchemes = new Set(["https:", "mailto:", "tel:", "sms:"]);

export interface DraftContext {
  // Slugs already given out in the draft or the published snapshot. Only these may be resubmitted.
  knownProductSlugs: ReadonlySet<string>;
  knownPostSlugs: ReadonlySet<string>;
  // Image IDs uploaded to this site.
  imageIds: ReadonlySet<string>;
}

export type DraftCheck = { ok: true; content: ShopContent } | { ok: false; error: string };

class InvalidDraft extends Error {}

function fail(message: string): never {
  throw new InvalidDraft(message);
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(`${field} must be an object`);
  return value as Record<string, unknown>;
}

function list(value: unknown, field: string, max: number): unknown[] {
  if (!Array.isArray(value)) fail(`${field} must be a list`);
  if (value.length > max) fail(`${field} allows at most ${max} entries`);
  return value;
}

function text(value: unknown, field: string, max: number, { required = false } = {}): string {
  if (value === undefined && !required) return "";
  if (typeof value !== "string") fail(`${field} must be text`);
  const trimmed = value.trim();
  if (required && trimmed === "") fail(`${field} is required`);
  if (trimmed.length > max) fail(`${field} allows at most ${max} characters`);
  return trimmed;
}

function choice<T extends string>(value: unknown, field: string, options: readonly T[]): T {
  if (!options.includes(value as T)) fail(`${field} must be one of ${options.join(", ")}`);
  return value as T;
}

function isEmail(address: string) {
  const [local, domain, extra] = address.split("@");
  if (!local || !domain || extra !== undefined || address.length > 254 || local.length > 64) return false;
  if (!local.split(".").every(part => /^[a-z0-9_+'-]+$/i.test(part))) return false;
  return domain.includes(".") && domain.split(".").every(label =>
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label));
}

function contactUrl(value: unknown): string {
  const raw = text(value, "Contact link", contentLimits.urlLength);
  if (raw === "") return "";
  if (isEmail(raw)) return "mailto:" + raw;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    fail("Enter an email address or a full link, such as https://example.com/shop");
  }
  if (!contactSchemes.has(url.protocol)) fail("Enter an email address or a link starting with https:, mailto:, tel: or sms:");
  if (url.protocol === "https:" && (url.username || url.password)) fail("Contact link must not contain a password");
  return url.href;
}

function image(value: unknown, field: string, imageIds: ReadonlySet<string>): ImageReference {
  const entry = record(value, field);
  if (typeof entry.id !== "string" || !imageIds.has(entry.id)) fail(`${field} refers to an unknown photo`);
  return { id: entry.id, alt: text(entry.alt, `${field} description`, contentLimits.altLength) };
}

export function slugify(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, contentLimits.slugLength)
    .replace(/-+$/, "");
  return slug;
}

class SlugAssigner {
  private readonly taken: Set<string>;
  private readonly used = new Set<string>();

  constructor(private readonly known: ReadonlySet<string>, private readonly kind: string, private readonly fallback: string) {
    this.taken = new Set(known);
  }

  assign(submitted: unknown, title: string): string {
    if (submitted !== undefined && submitted !== "") {
      if (typeof submitted !== "string" || !this.known.has(submitted)) {
        fail(`A ${this.kind}'s address cannot be changed`);
      }
      if (this.used.has(submitted)) fail(`Two ${this.kind}s share the address ${submitted}`);
      this.used.add(submitted);
      return submitted;
    }

    const base = slugify(title) || this.fallback;
    let slug = base;
    for (let n = 2; this.taken.has(slug); n += 1) slug = `${base.slice(0, contentLimits.slugLength - 4)}-${n}`;
    this.taken.add(slug);
    this.used.add(slug);
    return slug;
  }
}

function product(value: unknown, index: number, slugs: SlugAssigner, imageIds: ReadonlySet<string>): Product {
  const field = `Piece ${index + 1}`;
  const entry = record(value, field);
  const title = text(entry.title, `${field} title`, contentLimits.titleLength, { required: true });
  const price = record(entry.price, `${field} price`);
  const amountMinor = price.amountMinor;
  if (typeof amountMinor !== "number" || !Number.isSafeInteger(amountMinor) || amountMinor < 0
    || amountMinor > contentLimits.maxAmountMinor) {
    fail(`${field} price must be a whole number of cents`);
  }
  const currency = price.currency;
  if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency)) fail(`${field} currency must be a three-letter code`);

  return {
    slug: slugs.assign(entry.slug, title),
    title,
    description: text(entry.description, `${field} description`, contentLimits.descriptionLength),
    price: { amountMinor, currency },
    availability: choice(entry.availability, `${field} availability`, availabilities),
    photos: list(entry.photos ?? [], `${field} photos`, contentLimits.photosPerProduct)
      .map((photo, n) => image(photo, `${field} photo ${n + 1}`, imageIds)),
  };
}

function post(value: unknown, index: number, slugs: SlugAssigner, imageIds: ReadonlySet<string>): Post {
  const field = `Post ${index + 1}`;
  const entry = record(value, field);
  const title = text(entry.title, `${field} title`, contentLimits.titleLength, { required: true });
  const result: Post = {
    slug: slugs.assign(entry.slug, title),
    title,
    body: text(entry.body, `${field} text`, contentLimits.bodyLength),
  };
  if (entry.photo !== undefined && entry.photo !== null) result.photo = image(entry.photo, `${field} photo`, imageIds);
  return result;
}

function theme(value: unknown): ShopContent["theme"] {
  const entry = record(value, "Theme");
  const sections = list(entry.sections, "Sections", sectionNames.length)
    .map((section) => choice(section, "Section", sectionNames));
  if (sections.length === 0) fail("Show at least one section");
  if (new Set(sections).size !== sections.length) fail("Each section can appear once");
  return {
    layout: choice(entry.layout, "Layout", layouts),
    palette: choice(entry.palette, "Colors", palettes),
    typography: choice(entry.typography, "Type", typographies),
    sections,
  };
}

// Builds the stored draft from untrusted editor input. Unknown fields are dropped and new slugs are assigned here.
export function prepareDraft(input: unknown, context: DraftContext): DraftCheck {
  try {
    const content = record(input, "Draft");
    const profile = record(content.profile, "Profile");
    const productSlugs = new SlugAssigner(context.knownProductSlugs, "piece", "piece");
    const postSlugs = new SlugAssigner(context.knownPostSlugs, "post", "post");
    const products = list(content.products, "Pieces", contentLimits.products);
    const posts = list(content.posts, "Posts", contentLimits.posts);

    const prepared: ShopContent = {
      profile: {
        name: text(profile.name, "Shop name", contentLimits.nameLength, { required: true }),
        introduction: text(profile.introduction, "Introduction", contentLimits.introductionLength),
        contactUrl: contactUrl(profile.contactUrl),
      },
      theme: theme(content.theme),
      products: products.map((entry, n) => product(entry, n, productSlugs, context.imageIds)),
      posts: posts.map((entry, n) => post(entry, n, postSlugs, context.imageIds)),
    };
    if (profile.cover !== undefined && profile.cover !== null) {
      prepared.profile.cover = image(profile.cover, "Cover photo", context.imageIds);
    }
    return { ok: true, content: prepared };
  } catch (error) {
    if (error instanceof InvalidDraft) return { ok: false, error: error.message };
    throw error;
  }
}

export function publishProblems(content: ShopContent): string[] {
  const problems: string[] = [];
  if (!content.profile.contactUrl) problems.push("Add an email address or contact link so buyers can ask about a piece");
  return problems;
}

export function imageIdsIn(content: ShopContent): string[] {
  return [
    content.profile.cover,
    ...content.products.flatMap((entry) => entry.photos),
    ...content.posts.map((entry) => entry.photo),
  ].flatMap((ref) => (ref ? [ref.id] : []));
}
