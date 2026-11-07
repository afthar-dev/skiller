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

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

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
    if (!SAFE_METHODS.has(request.method) && !headers.has("Idempotency-Key")) {
      headers.set("Idempotency-Key", crypto.randomUUID());
    }
    const outgoing = new Request(request, { headers });
    pristine.set(outgoing, outgoing.clone());
    return outgoing;
  },

  async onResponse({ request, response }) {
    if (response.ok) return response;
    const original = pristine.get(request);
    if (!original) return response;

    if (response.status === 401 && !NO_REFRESH_PATHS.some((p) => new URL(request.url).pathname.endsWith(p))) {
      const sent = request.headers.get("Authorization")?.replace(/^Bearer /, "") ?? null;
      const current = getAccessToken();
      // Another request may already have refreshed the token while this one was in flight.
      const token = current && current !== sent ? current : await refreshSession();
      if (!token) return response; // session lost; onSessionLost listeners already ran
      return retry(withToken(original, token)); // one retry only, never loops
    }

    if (response.status === 403) {
      const error = await readApiError(response);
      if (error.code === "STEP_UP_REQUIRED") {
        const verified = await stepUpHandler();
        if (!verified) return response;
        return retry(withToken(original, getAccessToken())); // same Idempotency-Key
      }
    }
    return response;
  },
};

export const api = createClient<paths>({
  baseUrl: env.apiUrl,
  credentials: "include",
  // Resolve fetch lazily so tests and polyfills can replace it.
  fetch: (request) => globalThis.fetch(request),
});

api.use(middleware);
