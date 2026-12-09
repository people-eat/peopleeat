# Infrastructure

## Deployment

This project is deployed via **Coolify** as a **Docker** container. Where that container sits among browsers, Postgres, and outside
services: [system-architecture.md](./architecture/system-architecture.md).

### Docker Build

Production uses two images:

| Image                                            | Dockerfile                | Contents                                                           |
| ------------------------------------------------ | ------------------------- | ------------------------------------------------------------------ |
| `ghcr.io/people-eat/peopleeat:runtime-base`      | `Dockerfile.runtime-base` | Node slim + allowlisted `node_modules` + Chromium (rarely changes) |
| `ghcr.io/people-eat/peopleeat:sha-…` / `:latest` | `Dockerfile`              | App build (`.output`) layered on `:runtime-base` (every deploy)    |

The app `Dockerfile` is a multi-stage build:

1. **deps** — Installs all dependencies with `npm ci`
2. **build** — Copies dependencies, runs `npm run build` (Vite production build via TanStack Start)
3. **runtime** — `FROM` the prebaked [runtime base image](#runtime-base-image), then copies `.output/` and `ops/observability/register.mjs`

The `deps` stage installs the npm version declared in `package.json#packageManager` before running `npm ci`, so Docker builds resolve the
lockfile with the same npm version as CI. It strips `scripts.prepare` (husky) and `scripts.postinstall` (`npm dedupe`) before installing —
neither is useful in the image, and Playwright's postinstall would try to fetch browsers (Chromium lives only in the runtime base).
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1` is a second guard. A BuildKit cache mount on `/root/.npm` reuses tarballs when the lockfile changes
instead of re-downloading the whole tree. CD also exports BuildKit **layer** cache to GitHub Actions (scoped) and GHCR `:buildcache` /
`:runtime-base-buildcache` so ephemeral runners reuse layers across deploys — see [Docker build cache](#docker-build-cache). `.dockerignore`
keeps tests, most of `docs/`, editor config, and similar out of the build context so `COPY . .` in the build stage stays small.
**Exception:** `docs/features/**` is whitelisted so the admin product-docs wiki (`import.meta.glob` in
`src/server/agents/productDocsWiki.ts`) can bundle feature markdown into `.output/` at build time. Architecture / styles / other docs stay
out of the image context.

Nitro inlines most of the app; the runtime image still needs a small allowlist of packages that cannot be bundled — see
[Runtime base image](#runtime-base-image). Local / Coolify still only run the **app** image (`sha-…` / `latest`); Coolify never pulls
`:runtime-base` directly.

```bash
# Local: bake runtime base, then the app image (versions from the lockfile)
docker build -f Dockerfile.runtime-base \
  $(node scripts/runtimeBaseBuildArgs.mjs docker) \
  -t ghcr.io/people-eat/peopleeat:runtime-base .
docker build \
  --build-arg BUILD_SHA="$(git rev-parse HEAD)" \
  --build-arg RUNTIME_BASE=ghcr.io/people-eat/peopleeat:runtime-base \
  -t app .
docker run -p 3000:3000 \
  -e DATABASE_URL=... \
  -e sessionCookieName=... \
  -e WEB_PAGE_URL=... \
  -e VISITOR_IP_HASH_SALT=... \
  -e GOOGLE_GENERATIVE_AI_API_KEY=... \
  app
```

### Runtime base image

`Dockerfile.runtime-base` is the expensive, rarely invalidated half of production:

- Debian-based `node:26.13.0-slim` (Chromium's prebuilt binaries need glibc; Alpine will not work)
- npm pinned via `NPM_VERSION` build-arg (`package.json#packageManager`)
- Allowlisted `node_modules` only (not a full `npm ci --omit=dev`): `playwright` (Chromium-bidi cannot be inlined), `pg` / `pg-pool`
  (Nitro-external so OTel can patch queries), `sharp` (native image resize for OAuth avatars, also Nitro-external), and
  `@opentelemetry/api` + `@opentelemetry/instrumentation` + `instrumentation-http` + `instrumentation-pg` for the `--import` preload in
  [`ops/observability/register.mjs`](../ops/observability/register.mjs). See
  [architecture/observability.md](./architecture/observability.md) and [architecture/browser-capture.md](./architecture/browser-capture.md).
- `npx playwright install-deps chromium` + Chromium under `/ms-playwright` with `ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`

Versions are **build-args**, not `COPY package-lock.json`. `scripts/runtimeBaseBuildArgs.mjs` reads the lockfile and prints
`PLAYWRIGHT_VERSION`, `PG_VERSION`, OTel package versions, and `NPM_VERSION`. Docker layer keys are therefore the allowlist only: bumping
eslint (or any other unrelated dependency) does not re-download Chromium. A BuildKit cache mount (`id=playwright-chromium`) still avoids
re-fetching the browser when only the npm layer invalidates (e.g. an npm version bump).

`PLAYWRIGHT_BROWSERS_PATH=/ms-playwright` is set before install. Playwright resolves browsers relative to `$HOME/.cache/ms-playwright` by
default; install runs as `root` while the app container serves as `USER node`, so a shared path is required — otherwise Chromium lands under
`/root/.cache` and the runtime process searching `/home/node/.cache` fails with `browserType.launch: Executable doesn't exist…`.
`chmod -R a+rX /ms-playwright` lets the `node` user read root-created files.

CD builds and pushes `:runtime-base` on every deploy **before** the app image, then passes
`RUNTIME_BASE=ghcr.io/people-eat/peopleeat:runtime-base` into the app build. Warm GHA + registry cache for the base makes unchanged
allowlist versions a short no-op; the app build then only needs deps / `npm run build` / copy `.output`.

### Build output: nitro + TanStack Start

The `tanstackStart()` Vite plugin alone emits only a fetch-handler module (`export default { fetch }`) at `dist/server/server.js`. That
module has no top-level side effects — running it under Node imports the file and exits with code 0 without ever opening a port. To produce
a real Node entrypoint, `vite.config.ts` adds the `nitro/vite` plugin alongside `tanstackStart()`. Nitro wraps the fetch handler in a
`node:http` listener that reads `PORT` and `HOST` from the environment, and emits a self-contained bundle at `.output/server/index.mjs` with
its runtime dependencies inlined. Production launches that file **after** the OTel preload:
`node --import ./ops/observability/register.mjs .output/server/index.mjs`. A Nitro runtime plugin
(`src/server/nitro/clientConnectionAbortPlugin.ts`) treats client disconnects (`ECONNRESET` / `aborted`) as expected so they do not flood
Coolify logs — see [architecture/observability.md](./architecture/observability.md#client-connection-aborts).

**Passkeys / `reflect-metadata`:** the WebAuthn stack (`@simplewebauthn/server` → `@peculiar/x509` → `tsyringe`) requires the Reflect
metadata polyfill before `tsyringe` loads. Nitro's SSR rollup can place CJS `reflect-metadata` in the importer chunk body while
`@peculiar/x509` remains a static ESM sibling import, so `tsyringe` evaluates first and every SSR `loadEntries` fails with
`tsyringe requires a reflect polyfill`. The fix lives in `vite.config.ts` (`reflectMetadataForTsyringe` on Nitro's rollup) plus a direct
`reflect-metadata` dependency and first-line imports in the passkey / GraphQL server entry modules — see
[architecture/authentication.md](./architecture/authentication.md#passkeys-webauthn).

Local `npm run dev`: `vite.config.ts` sets `server.watch.ignored` to `**/docs/**`, and `src/styles.css` has `@source not "../docs"`, so
markdown edits under `docs/` do not wake the Vite watcher or rebuild Tailwind CSS. Restart the dev server after changing either of those
settings, and after editing `docs/features/*.md` when you need the admin product-docs wiki bundle to pick up the new text.

Coolify terminates TLS at Traefik and forwards plain HTTP into the container with `X-Forwarded-Proto: https`. srvx ≥0.11.22 (pulled in via
nitro) ignores those headers unless `trustProxy` is enabled, so `Request.url` reports `http://…`. Absolute URLs derived from `request.url`
(notably the SSR → `/api/graphql` hop in `routeLoaderGraphqlClient`) must not rely on it — see
[architecture/api-layer.md](./architecture/api-layer.md#session--cookie-handover).

Nitro inlines most application runtime deps (`react`, `@tanstack/react-router`, etc.) into `.output/`, but keeps `pg` / `pg-pool` and
`playwright` external. Those packages plus the OTel instrumentation preload live in `:runtime-base` — see above. Do not describe the app
image as "`.output` only."

### Health Check

The Dockerfile declares a `HEALTHCHECK` that hits `GET /api/health` (handler at `src/routes/api/health.ts`) every 30s using Node's built-in
`fetch`. The probe reads `process.env.PORT` (falling back to `3000`) so it always targets the same port nitro is listening on — Coolify
injects its own `PORT` value, and a hardcoded port would silently fail healthcheck and cause Traefik to respond with "no available server".
The endpoint returns `{ status: 'ok', version: '<commit-sha>' }` with HTTP 200 as soon as the HTTP listener is up — it deliberately does
**not** check the database, so a transient DB outage will not flap the container or trigger restarts.

The `version` field is the commit SHA of the running build. It is baked into the image at build time via the `BUILD_SHA` Docker build arg
(see `Dockerfile`), exposed as the `BUILD_SHA` environment variable inside the container, and read through `EnvironmentVariables.buildSha`.
When the image is built without the build arg (e.g. local `docker build` without `--build-arg BUILD_SHA=...`), `version` is `"unknown"`. The
CD workflow uses this field to verify a deploy actually replaced the running container — see
[Continuous Deployment](#continuous-deployment-cd-github-actions). The Docker `HEALTHCHECK` itself only inspects the response status, not
the body, so adding the field is backward compatible.

Coolify reads the image's `HEALTHCHECK` automatically; no extra configuration is needed in the Coolify UI. If you want a stricter readiness
probe (e.g. fail when the DB is unreachable), extend the handler — but be aware Coolify will then mark the container unhealthy and may
restart it during DB blips.

### Environment Variables

The following environment variables must be configured in the deployment environment. They are validated at startup by
`src/server/env/environmentVariablesCreate.ts` — see [architecture/environment.md](./architecture/environment.md).

| Variable                                | Required | Description                                                                                                                                                                                                                                                                                                                                                                                                                   |
| --------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                          | Yes      | PostgreSQL connection string                                                                                                                                                                                                                                                                                                                                                                                                  |
| `sessionCookieName`                     | Yes      | Name of the cookie used to store the session ID                                                                                                                                                                                                                                                                                                                                                                               |
| `WEB_PAGE_URL`                          | Yes      | Absolute origin of the deployed site, no trailing slash (e.g. `https://example.com`). Drives canonical URLs, hreflang alternates, the dynamic `/sitemap.xml`, and `/robots.txt` — see [architecture/discovery-seo.md](./architecture/discovery-seo.md)                                                                                                                                                                        |
| `SEARCH_NOINDEX`                        | No       | `true` / `false` (default unset = `false`). When true, the origin is kept out of search indexes: `robots.txt` `Disallow: /`, `X-Robots-Tag: noindex, nofollow`, and every page meta robots tag. Set on Coolify for **test** and **demo**. Leave unset on production. Runtime, not a Docker build arg — the same image is deployed to every environment — see [architecture/discovery-seo.md](./architecture/discovery-seo.md) |
| `VISITOR_IP_HASH_SALT`                  | Yes      | Per-deploy salt mixed into `SHA256(salt + ":" + clientIp)` before it lands in `Sessions.ipHash`. Generate with `openssl rand -hex 32`; treat as a secret — see [architecture/authentication.md](./architecture/authentication.md)                                                                                                                                                                                             |
| `GOOGLE_GENERATIVE_AI_API_KEY`          | Yes      | Google Generative AI API key for Gemini language models                                                                                                                                                                                                                                                                                                                                                                       |
| `GOOGLE_PLACES_API_KEY`                 | Yes      | Google Places API (New) Text Search + Routes API driving distance (`serverRuntime.places` / `Session.locationSuggestions` / booking travel) — see [features/cook-profile.md](./features/cook-profile.md)                                                                                                                                                                                                                      |
| `GOOGLE_OAUTH_CLIENT_ID`                | Yes      | Google OAuth client id for social log-on. Redirect URI is `{WEB_PAGE_URL}/api/auth/google/callback`. Product switch is feature toggle `SIGN_IN_GOOGLE` (missing = off) — see [features/sign-in.md](./features/sign-in.md)                                                                                                                                                                                                     |
| `GOOGLE_OAUTH_CLIENT_SECRET`            | Yes      | Google OAuth client secret. Tokens are exchanged on the callback and not stored.                                                                                                                                                                                                                                                                                                                                              |
| `GOOGLE_OAUTH_PEOPLE_SCOPES`            | Yes      | `true` / `false`. When true, the authorize URL also requests People phone and birthday scopes (sensitive; keep false in production until the consent screen is verified)                                                                                                                                                                                                                                                      |
| `FACEBOOK_OAUTH_CLIENT_ID`              | Yes      | Meta App ID for Facebook Login. Redirect URI is `{WEB_PAGE_URL}/api/auth/facebook/callback`. Product switch is feature toggle `SIGN_IN_FACEBOOK` (missing = off) — see [features/sign-in.md](./features/sign-in.md)                                                                                                                                                                                                           |
| `FACEBOOK_OAUTH_CLIENT_SECRET`          | Yes      | Meta App Secret. Tokens are exchanged on the callback and not stored.                                                                                                                                                                                                                                                                                                                                                         |
| `SERVER_TOKEN_SECRET`                   | Yes      | HMAC secret signing short-lived server-side render tokens for `serverRuntime.browser.capture()` against authenticated `/server/*` routes — see [architecture/browser-capture.md](./architecture/browser-capture.md)                                                                                                                                                                                                           |
| `AUTH_OTP_PEPPER`                       | Yes      | HMAC pepper for email OTP code hashes / TOTP recovery-code hashes; also derives the AES key for encrypted OTP reuse ciphertext                                                                                                                                                                                                                                                                                                |
| `AUTH_TOTP_ENCRYPTION_KEY`              | Yes      | AES-256-GCM key as 64 hex chars for TOTP secrets — see [architecture/authentication.md](./architecture/authentication.md)                                                                                                                                                                                                                                                                                                     |
| `STRIPE_SECRET_KEY`                     | Yes      | Stripe secret key for Connect payments (`serverRuntime.stripe`) — see [architecture/stripe-payment.md](./architecture/stripe-payment.md)                                                                                                                                                                                                                                                                                      |
| `STRIPE_WEBHOOK_SECRET`                 | Yes      | Stripe webhook signing secret (`serverRuntime.stripe.webhookEventConstruct`) — Dashboard setup + event catalog in [architecture/stripe-payment.md](./architecture/stripe-payment.md#webhooks--dashboard-setup)                                                                                                                                                                                                                |
| `STRIPE_PUBLISHABLE_KEY`                | Yes      | Stripe publishable key for Elements (gift-card / booking checkout)                                                                                                                                                                                                                                                                                                                                                            |
| `RECAPTCHA_SECRET_KEY`                  | Yes      | Google reCAPTCHA v3 secret (server verify) for gift-card purchase                                                                                                                                                                                                                                                                                                                                                             |
| `RECAPTCHA_SITE_KEY`                    | Yes      | Google reCAPTCHA v3 site key (browser)                                                                                                                                                                                                                                                                                                                                                                                        |
| `LIVEKIT_URL`                           | Yes      | LiveKit WebSocket URL (`wss://…`) for offer video calls (`serverRuntime.livekit`) — see [features/booking-request-offer-calls.md](./features/booking-request-offer-calls.md)                                                                                                                                                                                                                                                  |
| `LIVEKIT_API_KEY`                       | Yes      | LiveKit API key (must match the self-hosted LiveKit `keys:` map and the Egress worker)                                                                                                                                                                                                                                                                                                                                        |
| `LIVEKIT_API_SECRET`                    | Yes      | LiveKit API secret                                                                                                                                                                                                                                                                                                                                                                                                            |
| `LIVEKIT_ROOM_PREFIX`                   | No       | Optional room-name prefix so multi-env DBs sharing one LiveKit cluster do not collide (default: `WEB_PAGE_URL` hostname). No LiveKit webhook — rooms end via leave + sweep job                                                                                                                                                                                                                                                |
| `OBJECT_STORAGE_S3_BUCKET`              | Yes      | Garage/S3 bucket for shared object storage (`serverRuntime.objectStorage`). First consumer: call-recording audio — see [architecture/file-storage.md](./architecture/file-storage.md)                                                                                                                                                                                                                                         |
| `OBJECT_STORAGE_S3_ENDPOINT`            | Yes      | S3 API endpoint (e.g. `https://garage-s3.example.com`). Must be reachable by the LiveKit Egress worker                                                                                                                                                                                                                                                                                                                        |
| `OBJECT_STORAGE_S3_REGION`              | Yes      | S3 region (must match Garage `s3_region`)                                                                                                                                                                                                                                                                                                                                                                                     |
| `OBJECT_STORAGE_S3_ACCESS_KEY_ID`       | Yes      | Garage/S3 access key                                                                                                                                                                                                                                                                                                                                                                                                          |
| `OBJECT_STORAGE_S3_SECRET_ACCESS_KEY`   | Yes      | Garage/S3 secret key                                                                                                                                                                                                                                                                                                                                                                                                          |
| `OBJECT_STORAGE_S3_FORCE_PATH_STYLE`    | No       | Path-style addressing for Garage/Traefik (default `true`; set `false` to disable)                                                                                                                                                                                                                                                                                                                                             |
| `KLAVIYO_PRIVATE_API_KEY`               | Yes      | Klaviyo private API key for marketing profile sync (`serverRuntime.klaviyo`) — see [features/klaviyo-profile-sync.md](./features/klaviyo-profile-sync.md). Transactional mail stays on Resend                                                                                                                                                                                                                                 |
| `KLAVIYO_NEWSLETTER_LIST_ID`            | No       | Optional Klaviyo list id for footer newsletter subscribe (`klaviyo.newsletterSubscribe`). When unset, subscriptions still persist in `NewsletterSubscriptions` — see [features/newsletter.md](./features/newsletter.md)                                                                                                                                                                                                       |
| `EMAIL_TRANSPORT`                       | No       | How `serverRuntime.email.send` delivers mail: `resend` (default) or `console` (print plaintext to the server terminal). Use `console` for local/dev so OTP codes appear without Resend credentials                                                                                                                                                                                                                            |
| `RESEND_API_KEY`                        | Yes\*    | Resend API key for transactional email. Required at boot when `EMAIL_TRANSPORT=resend`                                                                                                                                                                                                                                                                                                                                        |
| `RESEND_FROM_EMAIL`                     | Yes\*    | From address for Resend (e.g. `peopleeat@mail.people-eat.com`). `serverRuntime.email.send` prefixes `SITE_NAME` as the inbox display name. Required at boot when `EMAIL_TRANSPORT=resend`                                                                                                                                                                                                                                     |
| `RESEND_WEBHOOK_SECRET`                 | Yes\*    | Resend webhook signing secret (Svix). Required at boot when `EMAIL_TRANSPORT=resend`                                                                                                                                                                                                                                                                                                                                          |
| `SLACK_TRANSPORT`                       | No       | How `serverRuntime.slack` delivers ops posts: `slack` (default) or `console` (print to the server terminal). Use `console` for local/dev — see [features/slack-notifications.md](./features/slack-notifications.md)                                                                                                                                                                                                           |
| `SLACK_BOT_TOKEN`                       | Yes†     | Slack bot token for ops notifications. Required at boot when `SLACK_TRANSPORT=slack`                                                                                                                                                                                                                                                                                                                                          |
| `SLACK_SIGNING_SECRET`                  | Yes†     | Slack app signing secret for `POST /api/webhooks/slack` (Interactivity Request URL ack for admin URL buttons). Required at boot when `SLACK_TRANSPORT=slack`                                                                                                                                                                                                                                                                  |
| `SLACK_CHANNEL_BOOKING_REQUESTS`        | Yes†     | Default booking-request channel ID                                                                                                                                                                                                                                                                                                                                                                                            |
| `SLACK_CHANNEL_CASH_COWS`               | Yes†     | Large-group (≥12) booking-request channel ID                                                                                                                                                                                                                                                                                                                                                                                  |
| `SLACK_CHANNEL_SIGN_UPS`                | Yes†     | Customer / cook sign-up channel ID                                                                                                                                                                                                                                                                                                                                                                                            |
| `SLACK_CHANNEL_SUPPORT_REQUESTS`        | Yes†     | Support-request channel ID                                                                                                                                                                                                                                                                                                                                                                                                    |
| `SLACK_CHANNEL_GIFT_CARD_PURCHASES`     | Yes†     | Gift-card purchase channel ID                                                                                                                                                                                                                                                                                                                                                                                                 |
| `SLACK_CHANNEL_BOOKING_REQUEST_REPORTS` | Yes†     | Weekday booking digest channel ID                                                                                                                                                                                                                                                                                                                                                                                             |
| `SLACK_CHANNEL_OPS_ALERTS`              | Yes†     | Daily admin action-item report, Resend quota alerts, and other non-booking ops alerts channel ID                                                                                                                                                                                                                                                                                                                              |
| `SLACK_CHANNEL_WHATSAPP_MESSAGES`       | Yes†     | Inbound Concierge WhatsApp messages channel ID                                                                                                                                                                                                                                                                                                                                                                                |
| `WHATSAPP_TRANSPORT`                    | No       | How `serverRuntime.whatsapp` delivers WhatsApp: `meta` (default) or `console` (print to the server terminal). Use `console` for local/dev — see [architecture/whatsapp.md](./architecture/whatsapp.md)                                                                                                                                                                                                                        |
| `WHATSAPP_ACCESS_TOKEN`                 | Yes‡     | Meta Cloud API access token with message-send and WABA template-read access. Each template send checks exact copy, approved status, and Utility category. Required at boot when `WHATSAPP_TRANSPORT=meta`                                                                                                                                                                                                                     |
| `WHATSAPP_PHONE_NUMBER_ID`              | Yes‡     | Meta WhatsApp phone number id. Required at boot when `WHATSAPP_TRANSPORT=meta`                                                                                                                                                                                                                                                                                                                                                |
| `WHATSAPP_BUSINESS_ACCOUNT_ID`          | Yes‡     | WhatsApp Business Account id: `asset_id` in the WhatsApp Manager URL. Required at boot when `WHATSAPP_TRANSPORT=meta`                                                                                                                                                                                                                                                                                                         |
| `WHATSAPP_APP_SECRET`                   | Yes‡     | Meta app secret for `X-Hub-Signature-256` webhook verification. Required at boot when `WHATSAPP_TRANSPORT=meta`                                                                                                                                                                                                                                                                                                               |
| `WHATSAPP_WEBHOOK_VERIFY_TOKEN`         | Yes‡     | Token Meta sends on webhook subscription challenge. Required at boot when `WHATSAPP_TRANSPORT=meta`                                                                                                                                                                                                                                                                                                                           |
| `LANGFUSE_TRANSPORT`                    | No       | AI observability export: `off` (default) or `cloud`. See [architecture/observability.md](./architecture/observability.md)                                                                                                                                                                                                                                                                                                     |
| `LANGFUSE_PUBLIC_KEY`                   | Yes§     | Langfuse project public key. Required at boot when `LANGFUSE_TRANSPORT=cloud`                                                                                                                                                                                                                                                                                                                                                 |
| `LANGFUSE_SECRET_KEY`                   | Yes§     | Langfuse project secret key. Required at boot when `LANGFUSE_TRANSPORT=cloud`                                                                                                                                                                                                                                                                                                                                                 |
| `LANGFUSE_BASE_URL`                     | No       | Langfuse API base URL (default `https://cloud.langfuse.com`)                                                                                                                                                                                                                                                                                                                                                                  |
| `OTEL_TRANSPORT`                        | No       | General APM export: `off` (default), `otlp` (Grafana Cloud / OTLP), or `console`                                                                                                                                                                                                                                                                                                                                              |
| `OTEL_EXPORTER_OTLP_ENDPOINT`           | Yes¶     | OTLP HTTP endpoint. Required at boot when `OTEL_TRANSPORT=otlp`                                                                                                                                                                                                                                                                                                                                                               |
| `OTEL_EXPORTER_OTLP_HEADERS`            | No       | Optional OTLP auth headers (`Authorization=Basic …` or comma-separated `k=v` pairs)                                                                                                                                                                                                                                                                                                                                           |
| `OBSERVABILITY_ENVIRONMENT`             | No       | Trace/metric environment tag (default from `NODE_ENV`: `production` / `development` / `test`)                                                                                                                                                                                                                                                                                                                                 |
| `sessionCookieSecure`                   | No       | Set to `"true"` in production to mark the session cookie Secure. SameSite stays Lax — see [architecture/authentication.md](./architecture/authentication.md)                                                                                                                                                                                                                                                                  |
| `sessionCookieDomainScope`              | No       | Cookie domain scope for cross-subdomain sessions                                                                                                                                                                                                                                                                                                                                                                              |

\* Required at boot when `EMAIL_TRANSPORT=resend` (the default). Omitted when `EMAIL_TRANSPORT=console`. † Required at boot when
`SLACK_TRANSPORT=slack` (the default). Omitted when `SLACK_TRANSPORT=console`. ‡ Required at boot when `WHATSAPP_TRANSPORT=meta` (the
default). Omitted when `WHATSAPP_TRANSPORT=console`. § Required at boot when `LANGFUSE_TRANSPORT=cloud`. ¶ Required at boot when
`OTEL_TRANSPORT=otlp`.

Missing always-required names are logged as a multi-line `console.error` then the process throws — see
[architecture/environment.md](./architecture/environment.md).

### Database Migrations

Migrations are managed by Drizzle Kit. Run before or during deployment:

```bash
npm run db:migrate
```

Migration files live in the `drizzle/` directory and are committed to version control.

**Do not run `db:push` against prod or your dev DB.** `db:push` diffs your local `schema.ts` against the live DB and applies changes
directly, bypassing the `drizzle/` folder entirely — so the `drizzle.__drizzle_migrations` tracking table is never updated. The next
`db:migrate` will then try to re-run every unrecorded migration and fail on already-existing tables. `db:push` is only for the CI test
container (`drizzle-kit push` in `pipeline.yml`), which starts from an empty database each run.

If `db:push` has already been run by accident, the schema is up-to-date but the tracking table is out of sync. Recover with:

```bash
# Dry run — shows missing migration hashes and any phantom rows in the ledger
npm run db:reconcile

# Apply the fix — inserts the missing hashes (transactional; use --remove-phantoms if the dry run flagged any)
npm run db:reconcile -- --apply --remove-phantoms

# Verify
npm run db:check-applied
```

`scripts/migrationsReconcile.ts` reads `drizzle/meta/_journal.json`, hashes each migration's SQL the same way Drizzle does
(`sha256(file content)`), and inserts any hash that isn't already in `drizzle.__drizzle_migrations`, using the journal's `when` as
`created_at`. It never mutates schema — only the ledger. Run it once locally, then again with the prod `DATABASE_URL` for Coolify's DB.

**Wipe all app data (local/dev only).** Truncates every table in `public` and `pgboss` in one `TRUNCATE … CASCADE` (FK order handled by
Postgres) while leaving the `drizzle` schema — including `__drizzle_migrations` — untouched. Requires an explicit `--confirm`:

```bash
npm run db:wipe -- --confirm
```

## Continuous Integration & Deployment (GitHub Actions)

CI and CD live in a single workflow: `.github/workflows/pipeline.yml`. Gate jobs run in parallel on every pull request and push to `main` or
`production`; if all gates pass on a push, the `deploy` job builds and ships a Docker image to the matching Coolify environment (`main` →
test, `production` → production).

### Job graph

```
                      ┌─ changes (docs-only vs code) ──┐
                      │                                ├─ test (matrix 1/2, 2/2) ─► test-gate (check name: Test)
                      │                                ├─ e2e  (matrix 1/2, 2/2) ─► e2e-gate  (check name: End to end tests)
trigger ──────────────┤                                └─ check (commitlint + codegen + static analysis)
                      │
                      └─ migrations-check (test then prod) ──┐
                                                             ├──── deploy (push to main → test /
                      check / test-gate / e2e-gate ──────────┘           push to production → production)
                                                                         (Docker build + push + Coolify)
```

Typical gate wall-clock on a code PR is ~3–4 minutes (limited by Check or E2e); docs-only PRs skip Vitest shards, Playwright, and codegen
and run a lighter Check (commitlint + format + spell). Deploy adds ~4 minutes on push.

Node is pinned to **26.13.0** (LTS) in `.nvmrc`, `package.json#engines`, and every Dockerfile (`node:26.13.0-slim`). Bump those together
when moving Node versions. All gate jobs that install dependencies share the composite action at `.github/actions/setup` which runs
`actions/setup-node@v6` (reads `.nvmrc`), pins the npm version from `package.json#packageManager`, and runs `npm ci`. Update there if you
change the dependency-install flow.

Runners are pinned to `ubuntu-24.04` (not `ubuntu-latest`) so the Oct–Nov 2026 migration of `ubuntu-latest` → Ubuntu 26.04 does not surprise
CI. Revisit with `ubuntu-26.04` when ready to validate on the new image.

### Gate jobs

**changes** — classifies the change set as docs-only or code. Docs-only means every changed path is under `docs/`, ends in `.md`, or is
`AGENTS.md` / `CLAUDE.md`. Empty diffs, missing bases (force push / `workflow_dispatch`), and any other path count as code. Outputs
`code=true|false` for Check / Test / E2e.

**check** — commit lint, codegen freshness (code change sets only), and static analysis in one job (one `npm ci`). Commitlint runs for PR
and push events (same ranges as before). On **code** change sets: `graphql:generate` + `db:generate`, then `git diff --exit-code` on
`*.gen.ts` / `*.generated.ts` / `drizzle/` (fails if codegen output differs from what was committed, or if new untracked files appear). Then
format, spell, types, and usage run **in parallel**; lint runs after they all succeed (types before lint, matching local `npm run check` /
`scripts/checkRun.ts`, which also parallelizes commitlint in that first wave). On **docs-only** change sets: commitlint, then format + spell
in parallel only (skip codegen / types / lint / knip). Parallel logs are printed in collapsible groups so one failure does not hide another.

| Step (code PRs)   | Command                                                                                                                                                                                                                                                                                                                                           |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Commitlint        | `commitlint --from … --to …` (PR base→head or push before→after)                                                                                                                                                                                                                                                                                  |
| Codegen           | `npm run graphql:generate` + `npm run db:generate`, then diff committed generated files                                                                                                                                                                                                                                                           |
| Format (parallel) | `prettier --check .`                                                                                                                                                                                                                                                                                                                              |
| Spell (parallel)  | `cspell .` (root language English; `de`/`fr`/`it`/`ru`/`nl` dictionaries only via `.cspell.json` overrides on matching catalog trees and German-first ops)                                                                                                                                                                                        |
| Types (parallel)  | `tsc --noEmit` with a 4 GiB Node heap (`NODE_OPTIONS=--max-old-space-size=4096`). The check peaks near 3.3 GiB, so the default ~2 GiB heap aborts. The cap stays under the lint heap because this step shares the 8 GiB private runner with format, spell, and knip.                                                                              |
| Usage (parallel)  | `knip`                                                                                                                                                                                                                                                                                                                                            |
| Lint (after)      | `eslint .` with an 8 GiB Node heap (`NODE_OPTIONS=--max-old-space-size=8192`). Type-aware rules (`projectService`) run on `src/server/**` and `src/shared/**` only; other paths use `disableTypeChecked`. Still includes CQRS `commands`↔`queries` import bans and Tailwind canonical classes via `better-tailwindcss/enforce-canonical-classes`. |

**test** — Vitest shards against a PostgreSQL 17 service container when `changes.code` is true (matrix `shard: [1, 2]`,
`npx vitest run --shard=N/2`):

1. `npm ci`
2. `drizzle-kit push` (applies schema to the test database)
3. shard run

Env for the job mirrors `.env.test.example`: always-required placeholders plus `EMAIL_TRANSPORT=console`, `SLACK_TRANSPORT=console`, and
`WHATSAPP_TRANSPORT=console`. Stripe/email/AI/Slack/WhatsApp calls are stubbed via `serverRuntime` in unit tests; the placeholders satisfy
boot validation when code paths touch the real `environmentVariables` proxy.

**test-gate** (check name `Test`) — always runs. Docs-only: exits 0. Code: fails unless every Vitest shard succeeded. This is the required
branch-protection check (shard jobs use distinct names `Test (1/2)` / `Test (2/2)` so the graph stays readable).

**e2e** — Playwright shards when `changes.code` is true (matrix `shard: [1, 2]`, `npx playwright test --shard=N/2`). Each shard gets its own
runner, Postgres, Chromium cache restore, and Vite `webServer` — one browser worker per process, because concurrent browsers against a
shared `vite dev` overlay clicks (`vite-error-overlay`). Specs still isolate via nanoIds (no truncate) — see
[e2e.md](./architecture/e2e.md). Env mirrors `.env.test.example` (console email/Slack/WhatsApp transports) so `serverRuntimeCreate` can
boot. `STRIPE_SECRET_KEY=sk_test_ci_placeholder` selects an in-memory Stripe fixture so dual-accept e2e prepares a SetupIntent without a
live secret. A repository secret, when set, uses the real Stripe SDK instead. Do not deploy the placeholder key.

**e2e-gate** (check name `End to end tests`) — always runs. Docs-only: exits 0. Code: fails unless every Playwright shard succeeded.
Required branch-protection check (shard jobs use distinct names `End to end tests (1/2)` / `(2/2)`).

**migrations-check** — verifies that test and prod databases have applied every migration in the `drizzle/` folder. One job, one `npm ci`,
then `db:check-applied` against test then prod (labeled log groups). Fails the PR if any migration is missing — forces you to deploy
migrations before merging schema-dependent code. The script (`scripts/migrationsCheck.ts`) hashes each local migration's SQL with the same
algorithm Drizzle uses internally (`sha256(file content)`) and compares against rows in `drizzle.__drizzle_migrations`.

PRs from forks have no access to the DB secrets and so the job is skipped on them; require a maintainer push or branch to run the check.

If branch protection still lists separate **Commit lint** or **Codegen freshness** checks from an older workflow shape, remove them —
**Check** now covers both. Keep **Test**, **End to end tests**, and any other required names you already use (`Check`, `Migrations applied`,
…).

### Deploy job

Runs only on `push` to `main` or `production`, and only after every gate passes (`test-gate` and `e2e-gate` always report success or
failure; docs-only pushes do not need Vitest or Playwright to have run). A single non-matrix job picks secrets from the branch: `main` →
test Coolify UUID + `WEB_APP_URL_TEST`, `production` → production Coolify UUID + `WEB_APP_URL_PROD`.

The workflow concurrency group does not cancel an in-progress run. Deploys use a separate group (`deploy-test` / `deploy-production`,
`cancel-in-progress: false`) so concurrent deploys to the same environment queue rather than abort.

1. Resolves allowlist versions via `scripts/runtimeBaseBuildArgs.mjs`, builds/pushes [`:runtime-base`](#runtime-base-image), then
   builds/pushes the app image to **GitHub Container Registry** (GHCR) with Docker layer caching (see
   [Docker build cache](#docker-build-cache))
2. Tags the **app** image with the commit SHA and `latest` (Coolify never pulls `:runtime-base`)
3. PATCHes the matching Coolify application to point to the new image tag
4. Restarts that application via the Coolify API
5. Polls `${WEB_APP_URL_TEST|PROD}/api/health` until the response's `version` field equals the deployed commit SHA — fails the workflow on
   timeout (~5 minutes) so a Coolify restart that silently rolled back to the old image surfaces as a red deploy job

### Docker build cache

The deploy job's `docker/build-push-action` steps restore and export BuildKit **layer** cache from two backends (`mode=max` so intermediate
multi-stage layers stay reusable when only app code changes):

| Backend                           | Ref / scope                                                                                      | Why                                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GitHub Actions cache (`type=gha`) | App: read `scope=main` and `scope=<branch>`, write `scope=<branch>`. Base: `scope=runtime-base`. | Fast, co-located with runners. App scoping lets `production` reuse layers written on `main`. Base uses its own scope so Chromium layers do not fight the app cache budget. |
| GHCR registry (`type=registry`)   | App: `ghcr.io/<owner>/<repo>:buildcache`. Base: `…:runtime-base-buildcache`.                     | Survives the ~10 GiB per-repo GHA cache cap. Coolify continues to pull `sha-…` / `latest` — `*:buildcache` tags and `:runtime-base` are not Coolify app tags.              |

BuildKit `--mount=type=cache` (npm tarballs, Playwright Chromium download) is **local to the builder** and is not exported by these remote
backends. On ephemeral GitHub-hosted runners those mounts start cold whenever the corresponding `RUN` layer is invalidated. Layer cache with
`mode=max`, plus version build-args on the runtime base, is what avoids re-running Chromium install when allowlist versions are unchanged.

#### Future options (not implemented)

If deploy wall-clock is still dominated by Docker after the caches and runtime base above are warm, consider in order:

1. **Overlap image build with gate jobs** — run a `build` job in parallel with Check / Test / E2e (push a SHA-tagged image, or a staging
   tag), and have `deploy` only PATCH Coolify + restart + verify. Cuts push-to-live more than further Dockerfile micro-opts; keep gates
   required before Coolify restart so a red test never ships.
2. **Skip attestations if unused** — set `provenance: false` and `sbom: false` on `build-push-action` when you do not need image
   attestations (modest overhead on every build).
3. **Larger runners** — if `npm run build` inside the image dominates CPU time after layer hits, use a larger GitHub-hosted or self-hosted
   runner for the deploy (or parallel build) job only.

### Required secrets

| Secret                               | Description                                                                                                                           |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| `COOLIFY_URL`                        | Coolify instance URL (e.g. `https://coolify.example.com`)                                                                             |
| `COOLIFY_API_TOKEN`                  | Coolify API token (instance/team-scoped; used for both test and production deploys)                                                   |
| `COOLIFY_APPLICATION_UUID_TEST`      | Test application UUID                                                                                                                 |
| `COOLIFY_APPLICATION_UUID_PROD`      | Production application UUID                                                                                                           |
| `COOLIFY_APPLICATION_UUID_STORYBOOK` | Storybook Coolify application UUID (see [Storybook](#storybook--email-preview-coolify))                                               |
| `COOLIFY_APPLICATION_UUID_EMAIL`     | React Email preview Coolify application UUID (see [Storybook](#storybook--email-preview-coolify))                                     |
| `WEB_APP_URL_TEST`                   | Public URL of the test app — polled by the post-deploy verification step                                                              |
| `WEB_APP_URL_PROD`                   | Public URL of the production app — polled by the post-deploy verification step                                                        |
| `DATABASE_URL_TEST`                  | Connection string used by the test step of `migrations-check` — recommend a role with `SELECT` on `drizzle.__drizzle_migrations` only |
| `DATABASE_URL_PROD`                  | Connection string used by the prod step of `migrations-check` — recommend a role with `SELECT` on `drizzle.__drizzle_migrations` only |

> Note: the GitHub Actions secret `WEB_APP_URL` and the runtime env var `WEB_PAGE_URL` are different things. `WEB_APP_URL` is only read by
> the post-deploy health-check polling step in `pipeline.yml`; the running app reads `WEB_PAGE_URL` for canonical URLs and SEO. Set both to
> the matching public origin per environment (`WEB_APP_URL_TEST` / `WEB_APP_URL_PROD` alongside each app's `WEB_PAGE_URL`).

## Coolify Deployment Strategy

peopleeat runs **two Coolify applications**: test tracks `main`, production tracks the `production` branch. Promoting is an explicit `main`
→ `production` merge (manual gate before production).

| Environment | Coolify Resource    | Branch       | Trigger                              |
| ----------- | ------------------- | ------------ | ------------------------------------ |
| Test        | Application         | `main`       | Push to `main` (CD)                  |
| Production  | Application         | `production` | Merge `main` → `production` (manual) |
| Preview     | Preview Deployments | PR branches  | Pull request open/update (on test)   |

**Setup in Coolify:**

1. Create **two** Applications (Docker → GHCR) — test and production — each with its own domain, env vars, and PostgreSQL database
2. Point both at `ghcr.io/<owner>/<repo>` (CD updates the image tag on every deploy)
3. **Authenticate the Coolify host to GHCR** — packages under `ghcr.io` are private by default. The Coolify app UI only has **Docker Image**
   / **Tag** fields (no username/password). The GitHub App under Sources authenticates **git**, not `docker pull`. Without a host-level
   registry login, rolling update fails at `docker compose pull` with `error from registry: unauthorized` even when Actions pushed
   successfully.
   - GitHub → Settings → Developer settings → Personal access tokens → classic PAT with `read:packages` (authorize SSO for the `people-eat`
     org if required)
   - SSH into the Coolify **deployment server** as the same user Coolify uses for Docker (usually **root**), then:

     ```bash
     printf '%s' 'YOUR_PAT' | docker login ghcr.io -u YOUR_GITHUB_USERNAME --password-stdin
     ```

     Credentials land in that user's `~/.docker/config.json`. Coolify must see them as root — if you logged in as a normal user, re-run as
     `root` (or copy the config into `/root/.docker/config.json`).

   - Alternatively make the GHCR package public (Package settings → Change visibility) if anonymous pulls are acceptable
4. Create a protected `production` branch on GitHub (require PRs, restrict who can merge)
5. Configure the dual-env secrets listed in [Required secrets](#required-secrets)
6. Optionally enable Preview Deployments on the **test** application

The `deploy` job in `.github/workflows/pipeline.yml` picks secrets from the branch: `main` → test only, `production` → production only.

### Per-PR Preview Deployments

Preview deployments spin up an ephemeral instance for each pull request and tear it down when the PR is merged or closed. Coolify v4 manages
the lifecycle natively against the test Application — no additional CD workflow is required.

**Setup in Coolify:**

1. Open the **test** Application → **Preview Deployments** tab
2. Enable preview deployments
3. Set the **Base Domain** (e.g. `preview.example.com`) — each PR gets `pr-<number>.preview.example.com`
4. Configure environment overrides for previews (typically a shared preview database)

For most teams, a **shared preview database** with schema push on deploy is sufficient:

```bash
npx drizzle-kit push
```

### Database Migrations in Deployment

Run migrations as part of the deploy process:

```bash
# Option A: Run before restarting (CI/CD step after image push)
DATABASE_URL=<env-url> npx drizzle-kit migrate

# Option B: Run on container start (entrypoint script)
#!/bin/sh
npx drizzle-kit migrate && node --import ./ops/observability/register.mjs .output/server/index.mjs
```

Option A is safer — if the migration fails, the old container keeps running.

## Storybook + Email preview (Coolify)

There is **one Storybook** and **one React Email preview**, both built from `main` and deployed as separate Coolify applications. Component
/ email surfaces live on `main`, so a production-branch copy would not show anything different — keep each single regardless of how many
runtime environments you add.

| Surface       | URL                                | Image                                  | Dockerfile             | Workflow                              |
| ------------- | ---------------------------------- | -------------------------------------- | ---------------------- | ------------------------------------- |
| Storybook     | `https://storybook.people-eat.com` | `ghcr.io/<owner>/<repo>/storybook`     | `Dockerfile.storybook` | `.github/workflows/storybook.yml`     |
| Email preview | `https://email.people-eat.com`     | `ghcr.io/<owner>/<repo>/email-preview` | `Dockerfile.email`     | `.github/workflows/email-preview.yml` |

Both are protected with **Coolify Basic Auth** (Traefik middleware in the Coolify UI — not application code).

### How it works

Each workflow runs on pushes to `main` that touch its surface (GitHub `paths` filter), or on manual `workflow_dispatch`. They run in
parallel with CI — a CI failure on the same commit shows as a separate red check and does not block these deploys.

| Workflow      | Redeploys when these change                                                                                                                          |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| Storybook     | `src/web/components/**`, `src/web/storybook/**`, `.storybook/**`, `Dockerfile.storybook`, `Dockerfile.storybook.dockerignore`, `docker/storybook/**` |
| Email preview | `src/server/email/**`, `Dockerfile.email`, `Dockerfile.email.dockerignore`                                                                           |

Deploy steps (same Coolify pattern as the main app, without `/api/health` SHA polling):

1. Build and push the image to GHCR (`:sha-…` + `:latest`)
2. PATCH the Coolify application to the new image tag
3. Restart the Coolify application

**Storybook** is a static `storybook-static/` build served by nginx (listens on Coolify’s `PORT`). **Email preview** runs `email build` then
`email start` (React Email’s Next preview app). The email image bakes `EMAIL_PREVIEW_WEB_PAGE_URL=https://demo.people-eat.com` so logo /
Instagram assets resolve against the test site. Local `npm run email:dev` still defaults to `http://localhost:3000`.

### Coolify + DNS setup

1. DNS: `storybook.people-eat.com` and `email.people-eat.com` → the Coolify / Traefik host
2. Create **two** Coolify Applications (Docker Image from GHCR) — Storybook and Email preview — pointing at the image names above
3. Authenticate the Coolify host to GHCR if not already (same `docker login ghcr.io` as the main app)
4. Attach each domain; enable **Basic Auth** on both applications
5. Set GitHub secrets `COOLIFY_APPLICATION_UUID_STORYBOOK` and `COOLIFY_APPLICATION_UUID_EMAIL` (reuse `COOLIFY_URL` + `COOLIFY_API_TOKEN`)
6. Disable GitHub Pages for this repo if it was still serving the old Storybook

### WhatsApp template maintenance

The bilingual Utility catalog, snapshot migration, and tracked redirects are deployed and tested in production. For future revisions,
register both languages as Utility using `scripts/whatsappTemplatesSync.ts` or WhatsApp Manager before switching the purpose mapping. URL
buttons use `/api/whatsapp/links/{opaque-id}` on the approved origin. Keep the snapshot/link columns and applied migrations; template
retirement does not remove message history or tracking. The provider continues to block pending, reclassified, or drifted variants rather
than sending at Marketing pricing. The Meta token must allow reading templates for `WHATSAPP_BUSINESS_ACCOUNT_ID` as well as sending
messages. Copy it from `asset_id` in the WhatsApp Manager URL. `business_id` in that URL is the Meta business portfolio, and
`WHATSAPP_PHONE_NUMBER_ID` is the phone number. A read rejected with HTTP 400 code 100 is one of those other ids, or a token without
template-read access on that account; the log includes Meta's message. See [architecture/whatsapp.md](./architecture/whatsapp.md) for
naming, registration commands, and status checks.
