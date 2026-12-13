# Pilot architecture

## Requests and identity

One TypeScript Cloudflare Worker serves the central dashboard and the approved shop hostnames. The deployment supplies the main host and shop suffix. Resolve an exact hostname to a stable site ID on public requests. Unknown hosts return 404. Keep dashboard sessions host-only on the central host.

Map each provider's stable subject to an internal user ID. Support Google and Facebook. Validate Instagram professional-account login and production eligibility in staging before enabling the button. A maker can also add their Instagram contact link independently. Linking another identity requires an authenticated owner and successful provider authentication. [Meta Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login)

## Ownership and approval

Use D1 for users, provider identities, site requests, sites, hostname mappings and content. A pending request records the requesting user and desired address. Approval is operator-only. Claim the unique address and associate one site with the approved request in a single database transaction. Retried approval returns that site. A declined request shows its decision in the dashboard.

Track hostname provisioning separately from approval. The provisioner takes a site ID and exact hostname, checks existing configuration and reports pending, ready or failed. Retry against the existing site after failure. Bind each shop explicitly as a Workers Custom Domain and wait for HTTPS readiness. Owner operations resolve the session user and verify site ownership server-side. [Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/)

## Editing and public reads

Foundation owns typed interfaces and fixtures for current user, owned site, provisioning, draft edits, publication and public reads. Editors write site-scoped drafts and preview them through the authenticated dashboard. Publishing atomically promotes a consistent version of content, media references and theme settings. Public reads select the published version for the resolved site. Key cached output by host, resource and published revision. Stable product addresses survive title and availability changes. On a shop hostname, a piece lives at `/products/<slug>` and a post at `/posts/<slug>` ([paths](../src/paths.ts)). The server assigns each slug from the first title and refuses later changes to it. The renderer also serves the `/products` and `/posts` indexes, and serves only raster images from `/media/<imageId>`. The message link accepts `https:`, `mailto:`, `sms:` and `tel:` destinations.

Store resized images in a private R2 Standard bucket. The editor resizes photos in the browser to JPEG before upload. Authorize uploads and enforce byte and per-site storage limits server-side (pilot defaults are 1 MiB per image and 50 MiB per site). The `media` table records each upload's site, size and sniffed type, so quota checks and image references can be verified without listing R2. Serve draft media through an owner-checked route. Public media requests must resolve to a published reference on that site. The public renderer and editor use the same content and theme contracts.

## Deployment and operating cost

The public repo supplies application source, migrations, example bindings and a local development path. The deployment supplies an immutable app revision, Worker name, D1 database, R2 bucket, main hostname, shop suffix, operator identity and provider credentials through deployment secrets. Keep infrastructure state and live account identifiers in the private deployment repo or its secret store. Use OpenTofu with the public Cloudflare provider and standalone configuration. Local development uses fixtures and a fake provisioner.

The deployment checks out an exact app commit and runs `npm ci`. It applies `migrations/` with the app's own Wrangler (`wrangler d1 migrations apply --remote`) before the new code goes live, so write migrations that are safe to run ahead of their code. It then bundles with `wrangler deploy --dry-run --outdir` and uploads one ES module with the compatibility date and flags from the app's Wrangler config. Keep Wrangler as a locked dev dependency and the output to a single module. Example local bindings use the same names as the deployment:

| Binding | Type | Purpose |
| --- | --- | --- |
| `DB` | D1 | Users, requests, sites, hostnames and content |
| `MEDIA` | R2 | Private media bucket |
| `MAIN_HOST` | text | Central dashboard hostname |
| `SHOP_SUFFIX` | text | Shop hostnames are `<address>.<SHOP_SUFFIX>` |
| `APP_REVISION` | text | Deployed commit SHA |
| `CF_VERSION_METADATA` | version metadata | Worker version ID |
| `CF_ACCOUNT_ID`, `CF_ZONE_ID`, `WORKER_NAME` | text | Where the provisioner binds shop Custom Domains |
| `SESSION_SECRET`, `OPERATOR_IDENTITY`, `PROVISIONER_API_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | secret | Set outside infrastructure state |

`OPERATOR_IDENTITY` is the operator's provider and stable subject, such as `google:<subject>`. Provider callbacks are `https://<MAIN_HOST>/auth/google/callback` and `https://<MAIN_HOST>/auth/facebook/callback`. Each environment registers these URLs with its own provider apps, so keep the paths stable. Infrastructure configuration binds only the main hostname and a health probe at `probe.<SHOP_SUFFIX>`, so refuse `probe` as a shop address. The provisioner creates and owns each shop's Custom Domain, and deploys never remove those domains. Leave workers.dev disabled, so the Worker is reached only through explicit hostnames.

Aim for zero spend in the pilot. Limit admissions and media use, cache public content, and check Worker requests, D1 reads/writes/storage and R2 storage/operations against account-wide allowances before inviting another maker. Pause admissions and review capacity when allowance headroom runs low. Record measured usage privately during staging acceptance. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/)
