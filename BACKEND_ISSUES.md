# Backend issues found during frontend integration

**Date:** 05 September 2026
**Tested against:** `https://skiller-backend-deployment.onrender.com`
**Found by:** frontend team, while wiring the gig marketplace and the subscription UI

Everything below was reproduced live against the deployed backend, more than once,
with freshly created accounts. Each issue lists the exact request, what came back,
and what the frontend can and cannot do about it.

Seven issues. Issues 1 and 2 look like the same underlying mistake. Issues 4-7
and the addendum at the end cover subscriptions and billing.

---

## 1. Register returns 500 but creates the account

**Severity: high — this blocks new signups.**

`POST /api/auth/register` answers `500 Internal Server Error`. The account is
created anyway. Logging in with the same credentials works straight away.

### Reproduce

```bash
curl -i -X POST https://skiller-backend-deployment.onrender.com/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"email":"probe.001@example.com","password":"Probe!12345","name":"Probe","username":"probe001","role":"student"}'
```

```
HTTP/1.1 500 Internal Server Error
Internal Server Error
```

Then, immediately:

```bash
curl -s -X POST https://skiller-backend-deployment.onrender.com/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"probe.001@example.com","password":"Probe!12345"}'
```

```
HTTP/1.1 200 OK
{"token":"eyJhbGciOi...","user":{"id":"...","role":"student","plan":"trial", ...}}
```

Reproduced with 7 different fresh accounts.

### What the user sees

The signup form shows an error and never receives a token, so the user is not
signed in. If they try again with the same email they are told it is taken. From
their side, signup is broken — but their account exists.

### Likely cause

Something that runs **after** the database commit throws. The verification email
is the obvious candidate, since the account row is clearly persisted before the
failure.

### Suggested fix

Wrap the post-commit work (email send, notifications, anything non-essential) so a
failure there is logged but cannot fail the request. The user row is already
committed at that point, so the response should be a success.

---

## 2. Gig application commits, then fails to return

**Severity: high — this is why gig applications appeared not to work.**

`POST /api/gigs/{gig_id}/apply` does not return successfully on the call that
creates the application. The application **is** saved. The very next identical
call answers `400 {"detail":"Already applied"}` in about 100ms, which proves the
first one landed.

Two failure shapes were observed, depending on where the request came from:

- `500 Internal Server Error` (plain text body), or
- the connection hangs for roughly 30 seconds and dies with no HTTP response at all.

### Reproduce

With a valid student token, against a gig the student has not applied to:

```bash
GIG=e21e6750-398f-486d-8437-df41b55459ca
TOKEN=<student jwt>

# first call - fails
curl -i -X POST "https://skiller-backend-deployment.onrender.com/api/gigs/$GIG/apply" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"message":"probe"}'

# second call, immediately after - proves the first one saved the row
curl -i -X POST "https://skiller-backend-deployment.onrender.com/api/gigs/$GIG/apply" \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"message":"probe"}'
```

Observed:

```
attempt 1 -> 500 Internal Server Error          (or: no response after ~30s)
attempt 2 -> 400 {"detail":"Already applied"}   (~113ms)
```

Reproduced with 5 fresh students across 3 different gigs. It happens every time,
never intermittently.

### What the user sees

The student submits an application, waits, and is told it failed. If they try
again they are told they have already applied. The creator does see the
application, so the two sides disagree about whether anything happened.

### Likely cause

Same shape as issue 1: the application row is committed and then a later step in
the same handler throws. Probably the notification to the gig owner.

### Current frontend workaround

The frontend now retries the request up to three times and treats
`400 "Already applied"` as success. This works, but it makes a normal application
take roughly 40 seconds and it sends up to three requests to do one thing. It
should be removed once this is fixed. See `applyForGig` in
`src/store/gigStore.js`.

---

## 3. `GET /api/wallet/me` returns 500

**Severity: medium — one frontend page fails to load, and the fix may be ours.**

```bash
curl -i https://skiller-backend-deployment.onrender.com/api/wallet/me \
  -H "Authorization: Bearer $TOKEN"
```

```
HTTP/1.1 500 Internal Server Error
```

The current route works fine:

```bash
curl -s https://skiller-backend-deployment.onrender.com/api/wallets/me \
  -H "Authorization: Bearer $TOKEN"
```

```
HTTP/1.1 200 OK
{"id":"...","balance":0.0,"pending_balance":0.0,"lifetime_earned":0.0,"owner_id":"..."}
```

The API handoff already lists `/api/wallet/me` as legacy and says not to use it,
so the frontend calling it is our bug — we will move `Billing.jsx` and
`Wallet.jsx` onto `/api/wallets/me`.

**The question for you:** should `/api/wallet/me` be removed entirely, or is it
still expected to serve something? Right now it is registered but throws, which is
the worst of both. If it is dead, please delete the route so nobody wires it up
again by accident.

---

## Smaller notes, not bugs

These are not broken, but they differ from the handoff document and cost us time.
Worth correcting in the docs.

### `GET /api/gigs/{gig_id}/applicants` returns an object, not a list

The handoff implies a list. The actual response is:

```json
{
  "gig": { "id": "...", "title": "QA Applicant Probe Gig" },
  "applications": [
    {
      "id": "...",
      "gig_id": "...",
      "user_id": "...",
      "username": "qastu7999000",
      "name": "QA Student Seven",
      "email": "qa.student7.999000@example.com",
      "avatar_url": "",
      "message": "applicant visibility probe",
      "status": "pending",
      "created_at": "2026-09-05T13:39:39.808061"
    }
  ]
}
```

We read it as a list, so every gig showed zero applicants even when applications
existed. Already fixed on our side — flagging it so the docs match reality.

### Application status starts at `pending`

The handoff's examples only show `shortlisted`, `hired` and `rejected`. The
initial value the backend actually stores is `pending`. Please confirm the full
set of valid values for `PATCH /api/gigs/applications/{id}/status`.

### `GET /api/gigs/mine` returns `application_count`

Singular, not `applications_count`. Not documented. Useful — please keep it, and
consider adding the same field to `GET /api/gigs`.

### 500 responses have a plain-text body

Every 500 returns the string `Internal Server Error` rather than
`{"detail": "..."}`. The frontend reads `detail` to show users a real reason, so
on a 500 we can only show a generic message. A JSON error body with a `detail`
field, even a vague one, would help.

### No route for a student's own applications

There is no endpoint for "which gigs have I applied to". A student cannot be shown
their application history, and after signing in on another device they cannot even
see which gigs they already applied to. We are currently tracking this in browser
storage, which is not real.

Requesting: `GET /api/gigs/applications/mine`, returning the caller's applications
with gig title, status and created_at.

---

## Suggested priority

1. **Issue 1** — signups are effectively broken for every new user.
2. **Issue 2** — same likely cause; fixing 1 may well fix 2.
3. **`GET /api/gigs/applications/mine`** — needed before students can see their applications.
4. **Issue 3** — tell us whether to delete the legacy wallet route.
5. Doc corrections above.

---

## Test data we left on the deployed backend

Created while testing. Safe to delete whenever.

| Account | Password | Role |
|---|---|---|
| `qa.student.576673@example.com` | `QaProbe!576673` | student |
| `qa.student3.111222@example.com` | `QaProbe!111222` | student |
| `qa.student4.333444@example.com` | `QaProbe!333444` | student |
| `qa.student5.555666@example.com` | `QaProbe!555666` | student |
| `qa.student6.777888@example.com` | `QaProbe!777888` | student |
| `qa.student7.999000@example.com` | `QaProbe!999000` | student |
| `qa.creator.242526@example.com` | `QaProbe!242526` | creator |

Plus one gig, "QA Applicant Probe Gig" (`b280885f-7975-41ce-8e64-75ac40dde530`),
owned by the creator account above, with one real application on it. There are
also test applications on the two pre-existing gigs.

---

# Addendum — subscription and billing (05 September 2026)

Found while building the subscription UI. Same testing method: live calls against
the deployed backend with freshly created accounts.

## 4. `GET /api/billing/plans` returns 500

```bash
curl -i https://skiller-backend-deployment.onrender.com/api/billing/plans \
  -H "Authorization: Bearer $TOKEN"
```

```
HTTP/1.1 500 Internal Server Error
```

`GET /api/subscriptions/plans` returns the same plans and works fine, so the
frontend now reads plans from there instead. Combined with issue 3, the Billing
page was requesting two endpoints that both 500, which is why it failed to load
at all.

Please either fix this route or tell us it is being retired, so we know whether
to keep reading from `/api/subscriptions/plans` permanently.

## 5. Two different sources of subscription truth, and they disagree

This one needs a decision from you, because we cannot tell which behaviour is
intended.

A brand new creator, immediately after registering and with no call to
`start-trial`:

```
GET  /api/billing/me            -> {"plan":"trial","is_premium":true,"days_left":29}
GET  /api/subscriptions/{id}    -> 404 {"detail":"Subscription not found"}
POST /api/courses               -> 200  (course created)
```

So:

- `plan` and `premium_until` are columns on the **user row**, written at
  registration. Every new account, creator or student, silently receives 30 days
  of "trial" without anyone calling `start-trial`.
- The **subscriptions table** is a separate record that only exists if
  `POST /api/subscriptions/start-trial` is called explicitly.
- Course creation is **not** gated on the subscriptions table. The handoff
  (section 12.2) documents "find subscription -> not active -> 403 Active
  creator subscription required". That is not the behaviour of the deployed
  code: we created a course with no subscription row at all.

The two also keep independent clocks and drift apart from the moment they are
created. On one test creator:

```
user.premium_until        2026-10-05T17:01:31   (set at registration)
subscription.expires_at   2026-10-05T16:55:40   (set at start-trial)
```

**Questions:**

1. Which is meant to be authoritative — the user columns or the subscriptions table?
2. Is the automatic 30-day trial at registration intended? It currently applies to
   students too, and nothing in the product explains what a student trial is.
3. Should `POST /api/courses` enforce the subscription gate described in the
   handoff? Right now it does not appear to.

**What we did meanwhile:** the UI renders `/api/billing/me`, because it is the
only endpoint that returns anything for a normal user, and because it matched
actual enforcement in testing. We treat it strictly as display data and rely on
your 403s for permission. If you confirm the subscriptions table is the real
one, we will switch.

## 6. `max_courses` is not in the plan records

The handoff says `GET /api/subscriptions/plans` "returns plan records including
creator max_courses", and documents limits of 3 / 15 / 50. The live response has
no such field:

```json
{"id":"837bd9eb-...","price":999,"is_active":true,"name":"Creator Monthly",
 "duration_days":30,"user_type":"creator","created_at":"2026-07-05T16:36:36.310537"}
```

Since the handoff also says not to hardcode limits, we cannot show a plan's course
allowance anywhere. Please add `max_courses` to the plan records. The UI already
renders it the moment the field appears, and stays silent while it does not.

## 7. Please confirm the checkout response shape

We did not call `POST /api/billing/checkout` at all, because the project's
Razorpay credentials are **live** keys and we were not willing to create real
orders. So this is a question, not a bug report.

The handoff documents:

```json
{"key_id":"...","order_id":"...","amount":999,"currency":"INR","prefill":{}}
```

The existing frontend code expected something different — a `status` field with
values `paid`, `mock` or `order_created`. Our new code tolerates both shapes.
Please confirm which one is real so we can delete the other branch.

Related request: **test-mode Razorpay credentials**. Nobody can verify the
payment flow end to end without them.

## Note on plan identity

`GET /api/billing/me` returns `plan` as a bare string (`"trial"`) with no
`plan_id`. There is no reliable way to match it against a record from
`/api/subscriptions/plans`, so the UI cannot mark which plan card is the user's
current one. Adding `plan_id` to the `/api/billing/me` response would fix this.

We also do not know what `plan` becomes after a successful paid subscription.
