# Deploying Skiller web: owner runbook

This is for the owner. Nothing here is done by an assistant or a helper: they never deploy, create accounts, touch DNS or enter keys. Every step that needs your accounts, your domain or a secret is written out so you can do it in order. Allow a couple of hours the first time.

Words used below: **web** is this repo (Next.js on Vercel), **API** is `skiller-backend`, **site** is the address people visit (for example `https://skiller.example`), **api host** is the address the API answers on (for example `https://api.skiller.example`).

## 0. Before you start: what has to exist

| Item | Who | Notes |
| --- | --- | --- |
| A domain you own, with DNS you can edit | you | Web and API must share a parent domain, see section 2 |
| Vercel account and a project linked to this repo | you | Section 1 |
| Production API running, reachable on `api.<domain>` | you | Its own runbook in the backend repo |
| Razorpay live account, KYC done | you | Section 5 |
| Sentry account (optional but recommended) | you | Section 4 |
| Final legal copy from the lawyer, grievance officer named | you and the lawyer | Section 6 |

## 1. Vercel project settings

- **Framework preset:** Next.js. **Root directory:** the repo root.
- **Node.js version:** the one in `.nvmrc` (24). In Vercel: Settings, General, Node.js Version, pick 24.x.
- **Package manager:** pnpm (Vercel reads `pnpm-lock.yaml`). Install command: `pnpm install --frozen-lockfile`.
- **Build command:** `pnpm build`. It checks the legal copy and then runs `next build`. Leave the output directory empty.
- **Production branch:** `main`. Preview deployments come from every other branch.

### Environment variables

Set them in Settings, Environment Variables. The build and the start both check them and stop, naming the variable, when a required one is missing or wrong. A name that looks like a secret and starts with `NEXT_PUBLIC_` fails the build, because Next would send it to every browser.

| Variable | Where it is read | Production | Preview and staging | What it is |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | browser and server | required, `https://` | required | The api host, with no trailing slash |
| `NEXT_PUBLIC_SITE_URL` | browser and server | required, `https://` | required | The site, for canonical addresses, the sitemap and the robots rules. It decides which host is allowed to be indexed |
| `SSR_SHARED_SECRET` | **server only** | required, 32+ characters | required | Same value as the API's `SSR_SHARED_SECRET`. It tells the API a public read comes from the web server, so visitors are rate limited by their own address and not the server's |
| `CSP_MODE` | **server only** | optional, default `enforce` | optional, default `report-only` | `enforce` or `report-only`. Start a new environment on `report-only`, look at Sentry for violations, then set `enforce` |
| `CSP_MEDIA_ORIGINS` | **server only** | required | recommended | Comma-separated origins that serve images and video: the public bucket (the API's `R2_PUBLIC_BASE_URL`) and the playback host (`R2_PLAYBACK_BASE_URL`). Example: `https://media.skiller.example,https://play.skiller.example` |
| `CSP_STORAGE_ORIGINS` | **server only** | required | recommended | Origin the browser uploads files to: the bucket endpoint the API signs upload addresses for (`R2_ENDPOINT`) |
| `NEXT_PUBLIC_SENTRY_DSN` | browser and server | optional | optional | Leave empty and Sentry stays off: nothing is captured or sent. The DSN is a public identifier, not a secret |
| `SENTRY_AUTH_TOKEN` | **server only, build time** | optional | not needed | Lets the build upload source maps. Without it the build still passes |
| `SENTRY_ORG`, `SENTRY_PROJECT` | **server only, build time** | with the token | not needed | Your Sentry organization and project slugs |
| `GRIEVANCE_OFFICER_NAME` | **server only** | required | recommended | Name shown on `/legal/grievance` |
| `GRIEVANCE_OFFICER_EMAIL` | **server only** | required | recommended | Address shown on `/legal/grievance` |
| `ALLOW_DRAFT_LEGAL` | build time | never set | `1` on staging only | Lets a production-mode build ship draft legal copy. See section 6 |

There is no Razorpay variable on the web side. The checkout response from the API carries the Razorpay key id, and only the key id ever reaches the browser. The key secret lives in the API only.

`VERCEL_ENV=production` is set by Vercel itself on the production deployment. Several checks (required variables, final legal copy, `https://` addresses, `noindex` rules) switch on it.

### What the CSP allows

Exactly: the site itself, the api host, Razorpay checkout hosts, the media and storage hosts above, and the Sentry ingest host taken from the DSN. No `unsafe-eval`, and no `unsafe-inline` for scripts (each page gets a one-time nonce). If a new media or storage host is added later, add it to `CSP_MEDIA_ORIGINS` or `CSP_STORAGE_ORIGINS`, or images, video and uploads stop working. In `report-only` mode nothing is blocked and violations are reported to Sentry.

## 2. Domain, cookie and CORS (the shared parent domain rule)

Sign-in is a cookie on the API (`SameSite=Lax`). It only works when the site and the api host share a parent domain.

1. Pick the site and the api host under one parent: site `skiller.example` (or `www.skiller.example`), api `api.skiller.example`. (`skiller-backend/docs/HOSTING.md` has the API side in full: hosting, database, buckets, the same variables.)
2. On the **API** set:
   - `COOKIE_DOMAIN=.skiller.example` (the parent, with a leading dot and without `https://`, as in the backend's `docs/HOSTING.md`)
   - `CORS_ORIGINS=https://skiller.example` (the site's exact origin; add `https://www.skiller.example` if both are used; comma-separated, no trailing slashes)
   - `WEB_BASE_URL=https://skiller.example`
   - `SSR_SHARED_SECRET=<the same 32+ character value as on Vercel>`
   - `TRUST_PROXY=<hops>` so the API reads the visitor address from `X-Forwarded-For` correctly behind its own proxy
3. On **Vercel** set `NEXT_PUBLIC_API_URL=https://api.skiller.example` and `NEXT_PUBLIC_SITE_URL=https://skiller.example`.
4. In Vercel, Settings, Domains: add the site domain (and `www`, redirecting to one of them). Add the DNS records Vercel shows.

Preview deployments on `*.vercel.app` cannot hold a session against the production API (different parent domain). Use staging for anything that needs sign-in.

## 3. Staging setup

Staging is a second copy of everything, under one parent domain of its own (`staging.skiller.example`), so sign-in works there.

1. A second API deployment with its own database, Redis and buckets, on `api.staging.skiller.example`. Its `COOKIE_DOMAIN=.staging.skiller.example` (its own parent, so staging and production cookies never meet), its `CORS_ORIGINS=https://staging.skiller.example`, its `WEB_BASE_URL=https://staging.skiller.example`. Use Razorpay **test** keys and test webhook secrets there.
2. A Vercel environment for it: a custom environment named `staging` (Settings, Environments) that deploys a `staging` branch, with domain `staging.skiller.example` and its own variables (`NEXT_PUBLIC_API_URL=https://api.staging.skiller.example`, `NEXT_PUBLIC_SITE_URL=https://staging.skiller.example`, its own `SSR_SHARED_SECRET`, the staging bucket hosts in the CSP lists).
3. Staging is never indexed: its host is not the production `NEXT_PUBLIC_SITE_URL` host, or `VERCEL_ENV` is not `production`, so every response carries `X-Robots-Tag: noindex, nofollow` and `robots.txt` says `Disallow: /`. You do not have to do anything for that.
4. Set `ALLOW_DRAFT_LEGAL=1` on staging only if staging runs a production-mode build while the legal copy is still draft.
5. Run the checks in section 9 against staging first.

## 4. Sentry

1. Create a Sentry project (platform: Next.js). Copy its DSN.
2. Vercel: set `NEXT_PUBLIC_SENTRY_DSN` to the DSN. Errors from the browser, the server and the edge are then reported. Traces are sampled at 10% in production, replay is off, and the app removes `Authorization` headers, the `skiller_rt` cookie, tokens, one-time codes and email addresses from every event before it leaves.
3. Source maps (optional): Sentry, Settings, Auth Tokens, create a token with project release and source-map scope. Set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG`, `SENTRY_PROJECT` in Vercel for the production environment. The next build uploads maps and deletes them from the deployment. Never put the token in a `NEXT_PUBLIC_` variable.
4. CSP violation reports go to the same project's security endpoint, taken from the DSN. Check Sentry after the first deploy while `CSP_MODE=report-only`.

## 5. Razorpay live

All of this is on the **API**, not the web.

1. Razorpay dashboard, switch to live mode. Generate live API keys. On the API set `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` to the live pair.
2. Webhooks (Dashboard, Developers, Webhooks). Add:
   - Payments: `https://api.skiller.example/v1/webhooks/razorpay`, with a secret you choose. Put the same secret in the API as `RAZORPAY_WEBHOOK_SECRET`. The events to tick are listed in the backend `README.md` under Payments.
   - RazorpayX payouts: `https://api.skiller.example/v1/webhooks/razorpayx`, with a **different** secret (the API refuses to boot if the two match), in the API as `RAZORPAYX_WEBHOOK_SECRET`. Also set `RAZORPAYX_ACCOUNT_NUMBER` to your RazorpayX account number.
   - (Not Razorpay) Email delivery events: `https://api.skiller.example/v1/webhooks/resend`, secret `RESEND_WEBHOOK_SECRET`.
3. `RAZORPAY_BASE_URL` stays unset in production (it points at a fake only in the test setup).
4. Do one real small payment with a live card on staging-like terms (for example a free-to-cheap course on production, then refund it from the admin) before announcing.

## 6. Legal copy (must be final before production)

- The pages are `content/legal/terms.md`, `privacy.md`, `refunds.md` and `grievance.md`. Each has front matter `title`, `updated` and `status`.
- **The shipped copy is a draft written by a helper, and it contains invented service levels: the grievance page says complaints are acknowledged within 24 hours and resolved within 15 days.** Nobody agreed to those numbers. The lawyer must replace them with commitments you can keep, and review everything else too.
- When the lawyer's text is in, set `status: final` and the `updated` date in each file. Draft pages show a "Draft, not yet reviewed" banner, are `noindex` and stay out of the sitemap. Final pages are indexed and listed in the sitemap.
- A production build (`VERCEL_ENV=production`) **fails while any legal file is `draft`**, so a production deployment cannot go out with placeholder copy by accident. `ALLOW_DRAFT_LEGAL=1` overrides it, for staging only.
- Set `GRIEVANCE_OFFICER_NAME` and `GRIEVANCE_OFFICER_EMAIL` to the real officer; the page and the footer use them.

## 7. DNS switch (old app to new)

Do this only after staging passes and the go-live checklist (section 10) is green.

1. Lower the TTL of the site's DNS records to 300 seconds a day before, so a revert is quick.
2. Deploy the production branch on Vercel and confirm the production deployment is healthy on its Vercel address, then run the smoke check against it (section 9).
3. Point the site domain at Vercel: in your DNS, set the records Vercel shows for the domain (an `A` record to the address Vercel gives for the apex, a `CNAME` to `cname.vercel-dns.com` for `www`; use exactly what Vercel displays).
4. Wait for the certificate (Vercel issues it automatically), then run the smoke check against the production address with `E2E_EXPECT_INDEXABLE=1`.
5. The old app's addresses redirect permanently to the new ones (for example `/login` to `/sign-in`, `/c/<name>` to `/u/<name>`, `/dashboard` to `/home`), so old bookmarks and search results keep working. The full list is `src/lib/redirects.ts`.
6. Submit `https://skiller.example/sitemap.xml` in Google Search Console and Bing Webmaster Tools (verify the domain there first).

## 8. Old app shutdown and repo archive

Only after the new site has been live and healthy for the period you are comfortable with (a week is common):

1. Take a final backup of anything the old app stored that the new API does not hold.
2. Turn off the old deployment and any scheduled jobs it ran.
3. Remove `RAZORPAY_KEY_SECRET` from `skiller-frontend/.env` on every machine. If that file was ever shared or committed anywhere, **rotate the Razorpay key secret** in the Razorpay dashboard and update the API.
4. Archive the old repo (GitHub, Settings, Archive this repository). Leave it readable.

## 9. Smoke check (reads only, safe to run any time)

`e2e/smoke.spec.ts` checks the landing page, the course catalog, a course page, the sign-in page, `robots.txt`, `sitemap.xml`, the security headers, a real 404 and an old-address redirect. It seeds nothing and creates no account.

```bash
pnpm install
pnpm exec playwright install chromium
E2E_BASE_URL=https://staging.skiller.example pnpm smoke
E2E_BASE_URL=https://skiller.example E2E_EXPECT_INDEXABLE=1 pnpm smoke
```

Without `E2E_EXPECT_INDEXABLE=1` it expects a non-production site: `Disallow: /` in robots and `X-Robots-Tag: noindex`. With it, it expects the production rules: the sitemap line, the signed-in areas disallowed, HSTS, no `noindex`.

## 10. Rollback

- **Bad web deployment:** Vercel, Deployments, open the previous good production deployment, Promote to Production (instant rollback). No rebuild, takes seconds. Fix forward on a branch afterwards.
- **Bad cutover:** put the DNS records back to the old app's values (this is why the TTL was lowered). The new site keeps running on its Vercel address meanwhile. Redirects live in the new app only, so after a DNS revert the old app serves its own addresses again.
- **Sentry or CSP noise after go-live:** set `CSP_MODE=report-only` in Vercel and redeploy (or promote the previous deployment) while you read the reports. Set it back to `enforce` once clear. Never loosen `script-src`.
- The API has its own rollback in the backend runbook. Web and API are compatible one version back; do not roll the API back past a migration without checking.

## 11. Go-live checklist (owner items)

Tick each before the DNS switch.

- [ ] Production **domain** bought and DNS editable; site and api host share a parent domain.
- [ ] **Accounts** exist: Vercel, Sentry (optional), Razorpay live, Resend (email sending domain verified), the storage provider.
- [ ] **Live keys** are set on the API (`RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, both webhook secrets, `RAZORPAYX_ACCOUNT_NUMBER`), and the three webhook URLs in section 5 are added and show a successful test delivery.
- [ ] `COOKIE_DOMAIN`, `CORS_ORIGINS`, `WEB_BASE_URL`, `SSR_SHARED_SECRET` set on the API; the Vercel variables in section 1 set for Production; the two `SSR_SHARED_SECRET` values are identical.
- [ ] **CA** (chartered accountant) has signed off GST, invoicing and the payout and refund arrangement.
- [ ] **Lawyer** has signed off the terms, privacy policy, refund policy and grievance page; the invented 24 hours / 15 days service levels are replaced; all four files are `status: final`; the grievance officer is named in the environment.
- [ ] The old `RAZORPAY_KEY_SECRET` is removed from `skiller-frontend/.env`, and **rotated** if it was ever shared.
- [ ] A staging run passed: sign-in, a course purchase with a Razorpay test card, a lesson, a refund request, an upload, no CSP violations reported.
- [ ] `pnpm smoke` passes against staging, then against production after the switch (with `E2E_EXPECT_INDEXABLE=1`).
- [ ] Lighthouse CI (`pnpm lhci`) passes on the release (mobile: performance 85, accessibility 95, SEO 95, best practices 90 on the landing page and a course page).
- [ ] Sitemap submitted in Search Console; `robots.txt` on production shows `Sitemap:` and no blanket `Disallow: /`.
- [ ] Rollback rehearsed once: you know where Promote to Production is, and the old DNS values are written down.
