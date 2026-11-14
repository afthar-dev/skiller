# skiller-web

Next.js (App Router) web app for Skiller.

## Setup

- Node 24, pnpm 10.17.1 (`corepack enable`).
- `pnpm install`, then copy `.env.example` to `.env.local`.
- `pnpm dev` starts the app. It needs the backend API running (see the backend README).

## Environment

| Variable | Used for |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | Base URL of the API, for the browser and for server rendering. |
| `NEXT_PUBLIC_SITE_URL` | Public URL of this app, for canonical links and structured data. |
| `NEXT_PUBLIC_E2E_HOOKS` | Test only. When `1`, the build exposes `window.__skillerE2e` so the browser tests can trigger a step-up. Never set it for a deployed build. |
| `OPENAPI_PATH` | `pnpm api:generate` only: the backend's `openapi.json` (default `../skiller-backend/openapi.json`). |

The API must list this app's origin in `CORS_ORIGINS` and set `COOKIE_DOMAIN` so the refresh cookie is sent from both.

## Scripts

- `pnpm dev | build | start | typecheck | lint | test` (Vitest).
- `pnpm api:generate` copies `OPENAPI_PATH` to `contract/openapi.json` and regenerates `src/lib/api/schema.gen.ts`.
- `pnpm api:check` compares `schema.gen.ts` with `contract/openapi.json` only (no backend repo needed; used in CI).
- `pnpm e2e` runs the browser tests; `pnpm e2e:down` removes the test containers if a run was interrupted.

## End-to-end tests

`pnpm e2e` runs Playwright against the real backend. It needs Docker and a checkout of the backend (default `../skiller-backend`, or set `BACKEND_DIR`). `e2e/support/stack.ts` does all of it:

1. starts Postgres 16, Redis 7 (`noeviction`) and MinIO from `docker-compose.e2e.yml` on high ports;
2. creates the two MinIO buckets, then starts a fake Resend server (the API sends sign-in mail to it and tests read the code back with `codeAfter`) and a fake Razorpay server (the API is started with `RAZORPAY_BASE_URL` pointing at it; it creates orders, reports payments and delivers signed webhooks, and tests drive it over HTTP, see `e2e/support/fake-razorpay.ts`);
3. migrates and seeds the database (the seeded super admin is `admin@skiller.test`), then starts the API and the worker from the backend's `dist/` with `NODE_ENV=development`, `COOKIE_DOMAIN=localhost`, `CORS_ORIGINS` set to the web origin, `RESEND_BASE_URL` pointing at the fake and the same `SSR_SHARED_SECRET` as the web server;
4. builds this app into `.next-e2e` (with `NEXT_PUBLIC_E2E_HOOKS=1`) and serves it;
5. removes the containers and stops every process when the run ends.

Every flow runs at 375 x 812 and 1280 x 800. Each test signs up with `uniqueEmail()` (the API allows 5 codes per email per 15 minutes) and its own browser context sends a made-up `X-Forwarded-For`, which the API trusts because the stack sets `TRUST_PROXY=1`, so the 20-codes-per-IP limit never links tests. Courses are made through the real API by `seedPublishedCourse` (a new creator builds and submits, the seeded admin approves; article and quiz lessons only, because ffmpeg is not needed). Everything that acts as the one seeded admin (approving, flagging, refunds, the step-up flow) takes the lock in `e2e/support/admin.ts`, because its sign-in codes arrive in one mailbox.

Backend build: the stack builds the backend when `dist/main.js` is missing. Set `E2E_BUILD_BACKEND=1` after pulling backend changes.

Defaults can be moved with `E2E_WEB_PORT` (3000), `E2E_API_PORT` (4300), `E2E_RESEND_PORT` (4310), `E2E_RAZORPAY_PORT` (4320), `E2E_PG_PORT` (55432), `E2E_REDIS_PORT` (56379) and `E2E_MINIO_PORT` (59000). While developing, `E2E_KEEP_SERVICES=1` leaves the containers up between runs and `E2E_SKIP_WEB_BUILD=1` reuses the last web build. Logs of the API, worker and web app are in `test-results/stack/`.

## Conventions

- Features live in `src/features/<name>` and are imported only through `@/features/<name>` (ESLint enforced). Use relative imports inside a feature.
- Fonts: Cabinet Grotesk and Satoshi (Fontshare, self-hosted in `src/app/fonts`).

## Cutover tools

- `docs/deploy.md`: the owner's runbook (Vercel settings, environment variables, domain and cookie rules, Sentry, Razorpay, DNS switch, rollback, go-live checklist).
- `pnpm smoke`: read-only checks of a deployed site, `E2E_BASE_URL=https://staging.example.com pnpm smoke` (add `E2E_EXPECT_INDEXABLE=1` for production).
- `pnpm lhci`: Lighthouse CI against a production build and the e2e backend (budget in `lighthouserc.json`).
