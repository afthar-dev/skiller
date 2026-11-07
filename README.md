# skiller-web

Next.js (App Router) web app for Skiller.

- Node 24, pnpm 10.17.1. Copy `.env.example` to `.env.local`.
- `pnpm dev | build | typecheck | lint | test`
- `pnpm api:generate` copies `OPENAPI_PATH` (default `../skiller-backend/openapi.json`) to `contract/openapi.json` and regenerates `src/lib/api/schema.gen.ts`.
- `pnpm api:check` compares `schema.gen.ts` with `contract/openapi.json` only (no backend repo needed; used in CI).
- Features live in `src/features/<name>` and are imported only through `@/features/<name>` (ESLint enforced). Use relative imports inside a feature.
- Fonts: Cabinet Grotesk and Satoshi (Fontshare, self-hosted in `src/app/fonts`).
