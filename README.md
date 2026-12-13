# Maker Sites

Maker Sites helps independent makers publish a storefront and blog from a phone. A buyer can find a piece, check its availability and message the maker to arrange a purchase.

## Start here

- [Product and pilot acceptance](docs/product.md) describes the experience for makers, buyers and the operator.
- [Architecture](docs/architecture.md) defines how accounts, publication and deployment fit together.
- [Mission schedule](docs/delivery.md) lists dependencies, tracking issues and the checks required for each handoff.

## Run locally

Use Node.js 22.19 or later with npm. From a fresh clone, install the locked dependencies, apply the schema, and load the two fictional shops.

```sh
npm ci
npm run db:migrate
npm run db:seed
npm run dev
```

The Worker listens on port 8787. Each shop hostname serves its published storefront. Browsers resolve `*.localhost` to your machine, so you can open http://fern-and-spindle.shops.localhost:8787/ directly. In another terminal, try both fixture hostnames and the signed-out dashboard.

```sh
curl --resolve fern-and-spindle.shops.localhost:8787:127.0.0.1 http://fern-and-spindle.shops.localhost:8787/
curl --resolve clay-finch.shops.localhost:8787:127.0.0.1 http://clay-finch.shops.localhost:8787/
curl --resolve dashboard.localhost:8787:127.0.0.1 http://dashboard.localhost:8787/
```

| Shop | Fixture owner ID | Site ID |
| --- | --- | --- |
| Fern & Spindle | `owner-fern` | `site-fern` |
| Clay Finch | `owner-clay` | `site-clay` |

To open the maker editor locally, sign in as a fixture owner on the dashboard host. `npm run dev` enables this fixture sign-in with `--var FIXTURE_SESSIONS:enabled`, and it only works when `MAIN_HOST` is a `.localhost` name. Without that variable, the editor uses the dashboard session, which requires HTTPS.

```text
http://dashboard.localhost:8787/dev/sign-in?user=owner-fern&next=/sites/site-fern/edit
```

Schema and fixture data persist locally under `.wrangler/state`. You can rerun the seed command without overwriting existing fixture records. The test harness uses its own local D1 and R2 storage and loads fresh fixtures for each test.

```sh
npm run typecheck
npm test
```

Local development and tests require no Cloudflare account, OAuth credentials, or secrets. The local dashboard keeps unconfigured providers hidden. Run `npm test -- test/dashboard.test.ts` to exercise sign-in, linking, review and recovery against local D1 with simulated provider responses. See [dashboard setup and staging checks](docs/dashboard.md) for live sign-in and owner actions.

### Worker bindings

| Name | Purpose | Local value |
| --- | --- | --- |
| `DB` | D1 database for users, sites, hostnames, and content | `maker-sites-local` |
| `MEDIA` | Private R2 bucket for site images | `maker-sites-media-local` |
| `MAIN_HOST` | Central dashboard hostname | `dashboard.localhost` |
| `SHOP_SUFFIX` | Suffix for generating shop hostnames during approval | `shops.localhost` |

The checked-in [Wrangler config](wrangler.jsonc) supplies local examples for these bindings. Deployment supplies its own configuration. The Worker resolves public reads by exact D1 hostname mapping.

### Public shop addresses

| Path | Page |
| --- | --- |
| `/` | Shop home in the published layout (`gallery` or `journal`) |
| `/products`, `/products/<slug>` | Product gallery and permanent product pages |
| `/posts`, `/posts/<slug>` | Blog index and posts |
| `/media/<imageId>` | An image referenced by the published snapshot, read from `MEDIA` at `<siteId>/<imageId>` |

Pages are cached with the Cache API under the host, path, published revision and `APP_REVISION`, and browsers revalidate with an ETag. Drafts, unpublished images and other shops' content return 404.

[Feature team examples](docs/foundation.md) show how to use the shared contracts for sign-in and approval, the editor, and public rendering.

## License

[MIT](LICENSE)
