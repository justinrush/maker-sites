# Dashboard and approval

The dashboard runs at the root of the main host. Sign in with Google or Facebook. To add another way in, choose **Link** while signed in and authenticate with that provider. Signing in separately first can create two users. The dashboard never combines accounts by email or transfers a linked identity between users.

Choose an address such as `willow-studio`. Pending requests reserve their address until a decision. Declining releases it and shows the maker the optional reason. Approving creates the site and mapping in one D1 batch. Repeat approval resolves to the same site. The site stays approved even if address setup fails.

The owner or operator can use **Retry setup** for pending or failed addresses. Setup runs on approval and on manual retries. The first Cloudflare attachment returns pending. Retry after certificate issuance. A ready address still needs a publication before it can serve a shop.

## Local acceptance

After `npm ci`, run `npm test -- test/dashboard.test.ts`. The tests use local migrations and fictional identities. They drive the dashboard handlers with real session cookies and D1 queries, replacing external HTTP responses and injecting a scripted provisioner. They cover two owners, simultaneous approval, decline, failed → pending → ready setup on one site, ownership enforcement, callback replay, linking conflicts and session revocation. The adapter test simulates Cloudflare responses. No provider app, public DNS or live TLS connection participates.

For authenticated editor routes use `new Sessions(env).resolve(request)` from [auth.ts](../src/auth.ts). Reject a missing user and pass only the resolved user ID to the ownership and draft APIs. Never serialize a session into the UI. Dashboard writes require a matching Origin. The session cookie is host-only, secure and valid for one day. Logout deletes the D1 session. Changing the session secret invalidates existing cookies.

## Owner actions before live use

1. Supply the [deployment bindings](architecture.md#deployment-and-operating-cost) privately. Use a random high-entropy session secret. Set the operator to the exact provider and stable subject used for sign-in. Other linked sign-ins do not confer review access.
2. Register the [Google web client](https://developers.google.com/identity/protocols/oauth2/web-server) at `https://<MAIN_HOST>/auth/google/callback` and [Facebook Login](https://developers.facebook.com/docs/graph-api/get-started/) at `https://<MAIN_HOST>/auth/facebook/callback`. Configure consent, test users, policy and deletion information, and production access as required by each app dashboard. Google uses openid and profile. Facebook uses public_profile and Graph v25.0. Only configured providers appear.
3. In separate browser profiles, test consent, cancellation, returning sign-in, linking and logout. Confirm linked sign-in returns to the same shop. Review two requests with the operator, repeat approval and verify the other owner cannot retry that site.
4. Check the provisioner token can [list](https://developers.cloudflare.com/api/workers/domains/methods/list/) and [attach Worker domains](https://developers.cloudflare.com/api/workers/domains/methods/update/) and has [SSL and Certificates Read](https://developers.cloudflare.com/api/ssl/certificate-packs/methods/list/) for the shop zone. The adapter checks the Worker and zone plus active certificate coverage of the exact name or its one-level wildcard. Verify the issued certificate is visible through this API in staging. Exercise recovery and confirm HTTPS from an external browser. Keep app IDs, subjects, secrets and live evidence private.

## Instagram eligibility

Keep the sign-in option disabled. [Instagram Login](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login) supports professional Business and Creator accounts without a linked Facebook Page. Personal accounts are ineligible. A maker can still use an Instagram contact link.

According to [Meta’s access levels](https://developers.facebook.com/documentation/instagram-platform/overview), Standard Access testing with managed accounts does not establish eligibility for independent makers. Serving external accounts needs Advanced Access, Business Verification and [App Review](https://developers.facebook.com/documentation/instagram-platform/app-review). Confirm the proposed use qualifies for `instagram_business_basic` before building a login-only integration. Supply reviewer access, reproducible instructions and a recording demonstrating permitted use. Verify stable subjects with professional test accounts, then confirm approval and external-account access in staging before enabling it. Only the documentation has been checked.
