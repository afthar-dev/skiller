# Skiller Frontend Deep Audit

## 1. Scope of this review

This review compares the current React + Vite frontend against the product requirements captured in the PRD stored in `memory/Skiller_PRD.docx`.

The PRD emphasizes a backend modernization plan that moves the platform toward:

- PostgreSQL-backed backend architecture
- Subscription management
- Wallet / token economy
- Course monetization
- Gig marketplace transactions
- Payment gateway integration
- Notification and WhatsApp-type engagement flows

The frontend currently contains a very rich experience layer for those concepts, but it is still mostly a client shell around an API contract. A large part of the PRD is not truly implemented inside this codebase; instead, the UI is wired to assume a backend already exposes those endpoints.

---

## 2. What the PRD expects the platform to ship

From the PRD, the expected product direction is:

1. Backend migration from MongoDB to PostgreSQL and FastAPI-style API architecture.
2. Subscription / premium access via plans and renewals.
3. Wallet and token economics with referral reward mechanics.
4. Course marketplace and enrollment flow.
5. Gig marketplace with applications and creator-side management.
6. Financial transparency views for wallet, ledger, and billing.
7. Payment integration (Razorpay-like checkout path).
8. Engagement / notification system with real-time awareness and push subscriptions.

The frontend contains screens and flows for all of these areas, but only some of them are coupled to a backend contract that can actually support the PRD end to end.

---

## 3. What is actually implemented in the frontend

### Strongly implemented UX areas

The following product surfaces are present in the codebase and look structurally complete:

- Authentication flow: login, register, forgot password, reset password, verify email.
- Role-aware homepage logic with creator vs student behavior.
- Feed, reels, explore, learning, search, notifications, messaging, community, and profile flows.
- Creator growth surfaces: dashboard, insights, CRM, creator storefront, wallet, billing.
- Monetization UI for subscriptions and token redemption.
- Realtime community chat with WebSocket support.
- Voice recorder and upload experience.

### UI/Flow coverage by area

| PRD area                | Frontend status         | Assessment                                                               |
| ----------------------- | ----------------------- | ------------------------------------------------------------------------ |
| Auth & role model       | Present                 | Good UX and route guards exist                                           |
| Feed / social discovery | Present                 | Strong feed and creator discovery surface                                |
| Courses marketplace     | Present                 | UI present, but likely depends on backend course APIs                    |
| Gig marketplace         | Present                 | Strong UI shell and apply flow present                                   |
| Wallet & token economy  | Present                 | UI is well-built and close to PRD shape                                  |
| Billing / subscriptions | Present                 | UI is well-developed, payment flow is wired to Razorpay                  |
| Community / messaging   | Present                 | Chat, reactions, typing, read receipts, and websocket support are strong |
| Notifications / push    | Partial                 | UI is there, but browser push setup is fragile and environment-dependent |
| Backend migration       | Not visible in frontend | Frontend cannot prove the migration; it only calls backend endpoints     |

---

## 4. The biggest product/engineering gaps versus the PRD

### Gap 1: The frontend is not actually the migration itself

The PRD is about backend modernization to PostgreSQL/FastAPI and revenue systems.

This frontend does not implement the migration, DB schema, or backend service logic. It instead expects a backend to exist and exposes the client side only.

What this means:

- The frontend can be visually complete.
- The backend contract still has to exist for the PRD to be delivered.
- The codebase does not currently verify or enforce the backend migration requirements.

### Gap 2: The monetization features are mostly UI shells

The following areas look mature in the UI but are really dependent on API responses:

- `/billing`
- `/wallet`
- `/dashboard`
- `/crm`
- `/community/:groupId`

The client does not contain domain logic for real accounting, subscription state transitions, commission settlement, escrow, or payout reconciliation. That logic belongs in the backend.

### Gap 3: Real-time features are only partially reliable

The frontend has WebSocket code for:

- Group chat in `src/pages/GroupChat.jsx`
- Notifications in `src/components/NotificationsBell.jsx`

These are good client-side attempts, but they are fragile because they depend on correct backend URLs and auth tokens being present. They are not self-contained or foolproof.

---

## 5. Code-level bugs / runtime risks found

### Issue A — Environment configuration is brittle and likely broken in production

Evidence:

- `src/lib/api.js` uses `import.meta.env.VITE_API_URL` as the base.
- If `VITE_API_URL` is missing, `API` becomes invalid.
- The app does not guard against this with a safe fallback.

Risk:

- All API requests can silently fail or resolve to broken URLs.
- The whole app becomes nonfunctional without the correct `.env` setup.

Severity: High

### Issue B — Vite-specific environment handling is used incorrectly in several places

Evidence:

- `src/lib/upload.js` uses `process.env.REACT_APP_BACKEND_URL`
- `src/components/NotificationsBell.jsx` uses `process.env.REACT_APP_BACKEND_URL`
- `src/pages/CreatorStorefront.jsx` uses `process.env.REACT_APP_BACKEND_URL`

These files are part of a Vite React app, where the correct environment API is `import.meta.env`, not `process.env`.

Risk:

- Runtime errors may occur when those paths execute, because `process` is not the right Vite environment object in the browser bundle.
- Share links and notification websockets can fail to build the proper destination URL.

Severity: High

### Issue C — The build is green, but the app still has a hard runtime dependency on the backend being configured correctly

I verified the current frontend with:

- `npm run build`

Result:

- Vite production build succeeds.
- Bundle output is generated successfully.

This means the code compiles, but that does not prove the product is working end-to-end. The remaining failures are likely configuration/runtime integration faults tied to missing backend infrastructure or a wrong env contract.

Severity: Medium

### Issue D — Notification and realtime sockets are tightly coupled to live backend connectivity

Evidence:

- `NotificationsBell` opens a WebSocket and registers push subscriptions.
- `GroupChat` opens a websocket to the chat endpoint.
- Both depend on expected backend routes like `/api/ws`, `/notifications`, `/push/vapid-public-key`, and `/community/...`.

Risk:

- If the backend is not serving those paths the UI will still render, but the key live features will fail silently.
- This creates a false impression of full product completeness.

Severity: High

### Issue E — Voice recording UX is not fully production-safe

Evidence:

- `src/components/VoiceRecorder.jsx` uses `alert("Microphone permission denied or unavailable.")`.

Risk:

- This is a poor user experience and blocks smooth product behavior in browsers where permission is denied or media recording is unavailable.
- It also adds a blocking browser prompt that is not consistent with the polished product direction in the PRD.

Severity: Medium

### Issue F — The app has a large JS bundle warning that points to a performance problem

Evidence:

- `npm run build` reports a chunk larger than 500 kB after minification.

Risk:

- The bundle is heavier than ideal and can hurt first-load performance.
- This is not a direct bug, but it is a valid optimization gap for a product that aims to scale and monetize user engagement.

Severity: Medium

### Issue G — The monetization pages are only as good as the backend contract they assume

Evidence:

- `src/pages/Billing.jsx` calls `/billing/plans`, `/billing/me`, `/wallet/me`, `/billing/checkout`, `/billing/verify-payment`.
- `src/pages/Wallet.jsx` depends on `/wallet/me` and `/wallet/redeem`.

Risk:

- The entire billing and wallet experience is UI-mapped, but the true business correctness of paying, renewing, redeeming, referrals, and settlement can only be verified against a backend that actually implements those flows.

Severity: High

---

## 6. What looks built well versus what is still missing

### What looks built well

- Routing and role guard structure are clean.
- Core social product surfaces are present.
- Billing and wallet UX are mature.
- Community messaging and realtime are well thought out.
- Creator dashboard and monetization surfaces approximate the product direction.

### What is still missing / incomplete

- Backend migration proof and database design coverage.
- A deterministic environment/config contract for the frontend-to-backend integration.
- Robust handling for missing or invalid API configuration.
- A real end-to-end payment system test path.
- Push notification and websocket reliability in production contexts.
- Backend-backed settlement / commissions / wallet reconciliation logic.

---

## 7. Practical verdict

### Product status

This frontend is more than a prototype: it already contains the shape of a strong social-learning-and-gig platform with monetization features.

### But the PRD is not yet fully satisfied

The codebase has the front-end scaffolding for the PRD’s monetization journey, but it is not a full PRD implementation because:

- the backend migration work is not visible here,
- the money flows are assumed through API contracts,
- the environment contract is fragile,
- and a number of runtime integration points are still dependent on the backend being fully available and correctly configured.

### Most important broken areas to fix first

1. Replace all `process.env.REACT_APP_BACKEND_URL` usage with the correct Vite environment approach.
2. Add a safe fallback for `VITE_API_URL` so API calls cannot become invalid by default.
3. Harden both websocket and push subscription initialization.
4. Review the billing and wallet API surface against the PRD to confirm that the backend endpoints match the UI assumptions.
5. Add a basic frontend smoke test or integration check for the core authenticated flows.

---

## 8. Final conclusion

The frontend is visually and structurally capable of representing the PRD’s intended product, and it already includes many of the customer-facing screens needed for a learn-to-earn, creator-first platform.

However, the codebase is still incomplete from a product-delivery perspective because the PRD’s core backend and monetization requirements are not truly implemented in this repo. The frontend is a solid layer on top of an API contract, but the actual business logic and backend migration pieces remain external to this codebase.

The most immediate code bugs are configuration and runtime integration issues, not missing JSX components. Those must be fixed before the frontend can be considered robustly production-ready.
