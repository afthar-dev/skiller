import createClient, { type Middleware } from "openapi-fetch";
import { env } from "@/lib/env";
import type { paths } from "./schema.gen";
import { readApiError } from "./errors";
import { refreshSession } from "./refresh";
import { getAccessToken } from "./token";

type StepUpHandler = () => Promise<boolean>;

let stepUpHandler: StepUpHandler = async () => false;

/** The UI registers a handler that asks for the email code. Resolve true once step-up succeeded. */
export function setStepUpHandler(handler: StepUpHandler): void {
  stepUpHandler = handler;
}

// Pristine copy of each outgoing request so it can be sent again (the original body is consumed).
const pristine = new WeakMap<Request, Request>();

function withToken(base: Request, token: string | null): Request {
  const req = base.clone();
  if (token) req.headers.set("Authorization", `Bearer ${token}`);
  else req.headers.delete("Authorization");
  return req;
}

// A 401 from these means "wrong code", not "session expired": never refresh for them.
const NO_REFRESH_PATHS = ["/v1/auth/otp/request", "/v1/auth/otp/verify", "/v1/auth/refresh"];

const retry = (req: Request) => globalThis.fetch(req);

const middleware: Middleware = {
  onRequest({ request }) {
    const headers = new Headers(request.headers);
    const token = getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    // No Idempotency-Key is added here: the routes that need one (payouts, orders, refunds) reject a call without it, and a key made per
    // call would hide a screen that forgot to make one per attempt. Callers pass newIdempotencyKey() from their attempt.
    const outgoing = new Request(request, { headers });
    pristine.set(outgoing, outgoing.clone());
    return outgoing;
  },

  /**
   * Recovers a failed call: an expired session (401) is refreshed and the call sent again, and a step-up demand (403 STEP_UP_REQUIRED)
   * is answered with the code dialog and the call sent again. Each recovery runs at most once, in either order, and every send is the
   * same request (same Idempotency-Key). An access token that expired while the step-up window was open meets both in a row.
   */
  async onResponse({ request, response }) {
    const original = pristine.get(request);
    if (!original) return response;

    let current = response;
    let refreshed = false;
    let steppedUp = false;
    while (!current.ok) {
      if (!refreshed && current.status === 401 && !NO_REFRESH_PATHS.some((p) => new URL(request.url).pathname.endsWith(p))) {
        refreshed = true;
        const sent = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? null;
        const latest = getAccessToken();
        // Another request may already have refreshed the token while this one was in flight.
        const token = latest && latest !== sent ? latest : await refreshSession();
        if (!token) return current; // session lost; onSessionLost listeners already ran
        current = await retry(withToken(original, token));
        continue;
      }
      if (!steppedUp && current.status === 403 && (await readApiError(current)).code === "STEP_UP_REQUIRED") {
        steppedUp = true;
        if (!(await stepUpHandler())) return current;
        current = await retry(withToken(original, getAccessToken()));
        continue;
      }
      return current;
    }
    return current;
  },
};

/** A fresh key for one user attempt (a tap on Withdraw, Pay, Refund). Make it when the attempt starts and send the same one on every retry of it. */
export const newIdempotencyKey = (): string => crypto.randomUUID();

export const api = createClient<paths>({
  baseUrl: env.apiUrl,
  credentials: "include",
  // Resolve fetch lazily so tests and polyfills can replace it.
  fetch: (request) => globalThis.fetch(request),
});

api.use(middleware);
