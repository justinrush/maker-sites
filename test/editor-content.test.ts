import { describe, expect, test } from "vitest";
import { prepareDraft, slugify, type DraftContext } from "../src/editor/content";
import { readCapped, sniffImageType } from "../src/editor/media";

function base() {
  return {
    profile: { name: "Fern & Spindle", introduction: "Handwoven.", contactUrl: "mailto:hello@fern-and-spindle.example" },
    theme: { layout: "gallery", palette: "fern", typography: "serif", sections: ["gallery", "journal"] },
    products: [{
      slug: "meadow-scarf", title: "Meadow Scarf", description: "Linen.",
      price: { amountMinor: 7800, currency: "USD" }, availability: "available", photos: [{ id: "img-1", alt: "Scarf" }],
    }],
    posts: [{ slug: "first-warp", title: "The first warp", body: "Wound the warp." }],
  };
}

const context: DraftContext = {
  knownProductSlugs: new Set(["meadow-scarf"]),
  knownPostSlugs: new Set(["first-warp"]),
  imageIds: new Set(["img-1", "img-2"]),
};

type Draft = ReturnType<typeof base>;

describe("prepareDraft", () => {
  test.each(["two@@example.com", "a..b@example.com", "a@-bad.example", "a@example.com?bcc=b@example.com"])(
    "rejects malformed plain email %s", (contactUrl) => {
      const draft = base();
      draft.profile.contactUrl = contactUrl;
      expect(prepareDraft(draft, context).ok).toBe(false);
    },
  );

  const cases: { name: string; edit: (draft: Draft) => unknown; error?: RegExp; check?: (content: Draft) => void }[] = [
    { name: "accepts the fixture shape", edit: (d) => d },
    {
      name: "assigns a slug to a new piece and avoids existing ones",
      edit: (d) => ({ ...d, products: [...d.products, { ...d.products[0], slug: "", title: "Meadow Scarf" }] }),
      check: (c) => expect(c.products.map((p) => p.slug)).toEqual(["meadow-scarf", "meadow-scarf-2"]),
    },
    {
      name: "keeps the slug when the title and availability change",
      edit: (d) => ({ ...d, products: [{ ...d.products[0], title: "Linen Scarf", availability: "sold" }] }),
      check: (c) => expect(c.products[0]).toMatchObject({ slug: "meadow-scarf", title: "Linen Scarf", availability: "sold" }),
    },
    {
      name: "refuses a renamed slug",
      edit: (d) => ({ ...d, products: [{ ...d.products[0], slug: "new-scarf" }] }),
      error: /cannot be changed/,
    },
    {
      name: "refuses two pieces sharing a slug",
      edit: (d) => ({ ...d, products: [d.products[0], d.products[0]] }),
      error: /share the address/,
    },
    {
      name: "assigns a post slug from its title",
      edit: (d) => ({ ...d, posts: [{ title: "Dye notes: Spring!", body: "" }, ...d.posts] }),
      check: (c) => expect(c.posts.map((p) => p.slug)).toEqual(["dye-notes-spring", "first-warp"]),
    },
    {
      name: "refuses a photo from outside the site",
      edit: (d) => ({ ...d, products: [{ ...d.products[0], photos: [{ id: "site-clay-image", alt: "" }] }] }),
      error: /unknown photo/,
    },
    {
      name: "converts a trimmed email address to a buyer contact link",
      edit: (d) => ({ ...d, profile: { ...d.profile, contactUrl: "  Fern.Shop+orders@example.com " } }),
      check: (c) => expect(c.profile.contactUrl).toBe("mailto:Fern.Shop+orders@example.com"),
    },
    {
      name: "preserves an existing email link with a custom subject",
      edit: (d) => ({ ...d, profile: { ...d.profile, contactUrl: "mailto:shop@example.com?subject=Custom%20order" } }),
      check: (c) => expect(c.profile.contactUrl).toBe("mailto:shop@example.com?subject=Custom%20order"),
    },
    {
      name: "refuses a script contact link",
      edit: (d) => ({ ...d, profile: { ...d.profile, contactUrl: "javascript:alert(1)" } }),
      error: /https:, mailto:/,
    },
    {
      name: "accepts an https messaging link",
      edit: (d) => ({ ...d, profile: { ...d.profile, contactUrl: "https://ig.me/m/fernandspindle" } }),
      check: (c) => expect(c.profile.contactUrl).toBe("https://ig.me/m/fernandspindle"),
    },
    {
      name: "refuses an unknown layout",
      edit: (d) => ({ ...d, theme: { ...d.theme, layout: "magazine" } }),
      error: /Layout/,
    },
    {
      name: "refuses a repeated section",
      edit: (d) => ({ ...d, theme: { ...d.theme, sections: ["gallery", "gallery"] } }),
      error: /once/,
    },
    {
      name: "refuses a fractional price",
      edit: (d) => ({ ...d, products: [{ ...d.products[0], price: { amountMinor: 12.5, currency: "USD" } }] }),
      error: /whole number/,
    },
    {
      name: "drops unknown fields",
      edit: (d) => ({ ...d, extra: true, profile: { ...d.profile, html: "<b>" } }),
      check: (c) => {
        expect(c).not.toHaveProperty("extra");
        expect(c.profile).not.toHaveProperty("html");
      },
    },
    {
      name: "requires a shop name",
      edit: (d) => ({ ...d, profile: { ...d.profile, name: "   " } }),
      error: /Shop name is required/,
    },
  ];

  for (const tc of cases) {
    test(tc.name, () => {
      const result = prepareDraft(tc.edit(base()), context);
      if (tc.error) {
        expect(result).toMatchObject({ ok: false, error: expect.stringMatching(tc.error) });
        return;
      }
      if (!result.ok) throw new Error(result.error);
      tc.check?.(result.content as unknown as Draft);
    });
  }
});

describe("slugify", () => {
  const cases = [
    { name: "ascii title", title: "Meadow Scarf", want: "meadow-scarf" },
    { name: "ampersand and accents", title: "Fern & Épinglé", want: "fern-and-epingle" },
    { name: "only symbols", title: "!!!", want: "" },
  ];
  for (const tc of cases) test(tc.name, () => expect(slugify(tc.title)).toBe(tc.want));
});

describe("media helpers", () => {
  const sniffCases = [
    { name: "jpeg", bytes: [0xff, 0xd8, 0xff, 0xe0], want: "image/jpeg" },
    { name: "png", bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], want: "image/png" },
    { name: "webp", bytes: [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50], want: "image/webp" },
    { name: "svg is refused", bytes: [...new TextEncoder().encode("<svg")], want: null },
  ];
  for (const tc of sniffCases) test(`sniffs ${tc.name}`, () => expect(sniffImageType(new Uint8Array(tc.bytes))).toBe(tc.want));

  const capCases = [
    { name: "under the limit", size: 10, limit: 16, stored: true },
    { name: "at the limit", size: 16, limit: 16, stored: true },
    { name: "over the limit", size: 17, limit: 16, stored: false },
  ];
  for (const tc of capCases) {
    test(`reads a body ${tc.name}`, async () => {
      const body = new Blob([new Uint8Array(tc.size)]).stream();
      const result = await readCapped(body, tc.limit);
      expect(result?.byteLength ?? null).toBe(tc.stored ? tc.size : null);
    });
  }
});
