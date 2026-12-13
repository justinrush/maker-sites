# Application foundation

The [shared contracts](../src/contracts.ts) define how the feature teams use identity, ownership, content, and provisioning. The [D1 store](../src/store.ts) implements provider lookup, ownership, draft and publication writes, and published reads. The [local fixture seed](../fixtures/shops.sql) gives each shop its own owner, theme, products, an existing published post, and an additional draft post. Use the [README](../README.md#run-locally) to start both shops.

## 3A · Sign-in, requests, and approval

Implement `CurrentUser.resolve(request)` with a verified dashboard session on `MAIN_HOST`. After validating a provider callback, look up the internal user by provider and stable subject. The fictional fixture identity below works against the seeded database. Pass the resulting server-verified user ID to ownership checks.

```ts
import { D1ShopStore } from "../src/store";

const store = new D1ShopStore(env.DB);
const user = await store.findUser({ provider: "google", subject: "fixture-fern" });
const site = user && await store.findOwnedSite(user.id, "site-fern");
```

After approval claims the address and creates the site, construct its exact hostname using `SHOP_SUFFIX`. Persist provisioning status for the mapping and retry using the same site ID and hostname. In a local approval test, inject the fake through the `HostnameProvisioner` interface.

```ts
import { FakeHostnameProvisioner } from "../fixtures/provisioner";
import type { HostnameProvisioner } from "../src/contracts";

const provisioner: HostnameProvisioner = new FakeHostnameProvisioner([
  { state: "failed", reason: "Fixture failure" },
  { state: "pending" },
  { state: "ready" },
]);
const target = { siteId: "site-fern", hostname: `fern-and-spindle.${env.SHOP_SUFFIX}` };
const firstAttempt = await provisioner.provision(target);
const retry = await provisioner.provision(target);
const readinessCheck = await provisioner.provision(target);
```

## 3B · Maker editor and publishing

Preview the owner-scoped draft in the dashboard. Pass the revision the maker edited when saving, or `null` when creating a first draft. Translate a conflict to an editor reload prompt and use the revision from a successful save for publication. The store changes the published snapshot in one statement, including the theme, content, and image references.

```ts
import type { CurrentUser, Publishing } from "../src/contracts";

async function publishIntroduction(
  request: Request,
  session: CurrentUser,
  store: Publishing,
  siteId: string,
  introduction: string,
) {
  const user = await session.resolve(request);
  if (!user) return { status: "signed-out" };

  const draft = await store.readDraft(user.id, siteId);
  if (!draft) return { status: "not-found" };

  const saved = await store.saveDraft(user.id, siteId, draft.revision, {
    ...draft.content,
    profile: { ...draft.content.profile, introduction },
  });
  if (saved.status !== "saved") return saved;

  return store.publish(user.id, siteId, saved.revision);
}
```

The editor lives in [`src/editor`](../src/editor). It serves `/sites/<siteId>/edit`, `/preview`, the `api/draft`, `api/publish` and `api/media` endpoints, and owner-only draft images at `/sites/<siteId>/media/<imageId>` on `MAIN_HOST`. It consumes `CurrentUser`, `SiteOwnership` and `Publishing` through `EditorDeps`. The Worker wires the 3A dashboard session, which requires HTTPS on `MAIN_HOST`. Under `npm run dev` it uses the local [fixture session](../fixtures/session.ts) instead. The dashboard's shop cards link to the editor.

Keep product slugs stable across edits. Use immutable objects under site-scoped keys such as `siteId/imageId` in `MEDIA`, and assign a new image ID when replacing an image.

## 3C · Public sites and buyer experience

Use `URL.hostname` to read the published snapshot for the request. A missing result maps to a 404. Use the hostname, resource, and revision for cache keys. Match product and post slugs against the snapshot. For images, check for a published reference in the same snapshot before reading its site-scoped key from `MEDIA`.

```ts
import type { PublicReads } from "../src/contracts";

async function readProduct(request: Request, publicReads: PublicReads, slug: string) {
  const url = new URL(request.url);
  const shop = await publicReads.readPublished(url.hostname);
  const product = shop?.content.products.find((entry) => entry.slug === slug);
  if (!shop || !product) return null;

  return {
    product,
    contactUrl: shop.content.profile.contactUrl,
    cacheKey: JSON.stringify([shop.hostname, url.pathname, shop.revision]),
  };
}
```

The storefront lives in [`src/public`](../src/public). `PublicSite` takes `PublicReads`, the `MEDIA` bucket, a `Cache` and the app revision. It serves the shop pages, the [shared product and post paths](../src/paths.ts), and published images on each shop hostname.
