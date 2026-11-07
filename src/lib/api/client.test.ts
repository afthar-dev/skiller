import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, setStepUpHandler } from "./client";
import { setAccessToken } from "./token";
import { onSessionLost, resetRefreshForTests } from "./refresh";
import { publicFetch } from "./server";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const err = (code: string, status: number) =>
  json(status, { error: { code, message: "m", details: null }, requestId: "r1" });

type Call = { url: string; method: string; auth: string | null; idem: string | null; credentials: string };
let calls: Call[];

function route(handler: (c: Call) => Response | Promise<Response>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const c: Call = {
        url: req.url,
        method: req.method,
        auth: req.headers.get("authorization"),
        idem: req.headers.get("idempotency-key"),
        credentials: req.credentials,
      };
      calls.push(c);
      return handler(c);
    }),
  );
}

const isRefresh = (c: Call) => c.url.endsWith("/v1/auth/refresh");
// Test paths are not in the generated schema, so the typed client is called loosely.
const get = (path: string) => (api.GET as (p: string) => Promise<{ response: Response }>)(path);
const post = (path: string, body: unknown) =>
  (api.POST as (p: string, o: unknown) => Promise<{ response: Response }>)(path, { body });

beforeEach(() => {
  calls = [];
  resetRefreshForTests();
  setAccessToken("old");
  setStepUpHandler(async () => false);
});
afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("sends one refresh for five parallel 401s and retries each once", async () => {
    route((c) => {
      if (isRefresh(c)) return json(200, { accessToken: "new" });
      return c.auth === "Bearer new" ? json(200, { ok: true }) : err("AUTH_SESSION_EXPIRED", 401);
    });
    const results = await Promise.all(Array.from({ length: 5 }, () => get("/v1/me")));
    expect(results.every((r) => r.response.status === 200)).toBe(true);
    expect(calls.filter(isRefresh)).toHaveLength(1);
    expect(calls.filter((c) => c.url.endsWith("/v1/me"))).toHaveLength(10);
  });

  it("does not refresh or sign out when a sign-in code is wrong (401 on otp verify)", async () => {
    const lost = vi.fn();
    onSessionLost(lost);
    route(() => err("OTP_INVALID", 401));
    const res = await post("/v1/auth/otp/verify", { challengeId: "c", code: "000000" });
    expect(res.response.status).toBe(401);
    expect(calls.filter(isRefresh)).toHaveLength(0);
    expect(lost).not.toHaveBeenCalled();
  });

  it("sends credentials: include", async () => {
    route(() => json(200, {}));
    await get("/v1/me");
    expect(calls[0].credentials).toBe("include");
  });

  it("retries the refresh on REFRESH_RACE and does not sign out", async () => {
    const lost = vi.fn();
    onSessionLost(lost);
    let refreshes = 0;
    route((c) => {
      if (isRefresh(c)) return ++refreshes === 1 ? err("REFRESH_RACE", 409) : json(200, { accessToken: "new" });
      return c.auth === "Bearer new" ? json(200, {}) : err("AUTH_SESSION_EXPIRED", 401);
    });
    const r = await get("/v1/me");
    expect(r.response.status).toBe(200);
    expect(refreshes).toBe(2);
    expect(lost).not.toHaveBeenCalled();
  });

  it("signs out once when refresh returns 401 and does not loop", async () => {
    const lost = vi.fn();
    onSessionLost(lost);
    route(() => err("AUTH_SESSION_EXPIRED", 401));
    const r = await get("/v1/me");
    expect(r.response.status).toBe(401);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(calls.filter(isRefresh)).toHaveLength(1);
    expect(calls.filter((c) => c.url.endsWith("/v1/me"))).toHaveLength(1);
  });

  it("does not refresh or sign out on 403", async () => {
    const lost = vi.fn();
    onSessionLost(lost);
    route(() => err("FORBIDDEN", 403));
    const r = await get("/v1/me");
    expect(r.response.status).toBe(403);
    expect(calls).toHaveLength(1);
    expect(lost).not.toHaveBeenCalled();
  });

  it("on STEP_UP_REQUIRED calls the handler and repeats the request with the same Idempotency-Key", async () => {
    const handler = vi.fn(async () => true);
    setStepUpHandler(handler);
    let n = 0;
    route(() => (++n === 1 ? err("STEP_UP_REQUIRED", 403) : json(200, { ok: true })));
    const r = await post("/v1/payouts", { amount: 1 });
    expect(r.response.status).toBe(200);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
    expect(calls[0].idem).toBeTruthy();
    expect(calls[1].idem).toBe(calls[0].idem);
  });

  it("does not repeat the request when the step-up handler returns false", async () => {
    setStepUpHandler(async () => false);
    route(() => err("STEP_UP_REQUIRED", 403));
    const r = await post("/v1/payouts", { amount: 1 });
    expect(r.response.status).toBe(403);
    expect(calls).toHaveLength(1);
  });
});

describe("publicFetch", () => {
  it("sends no credentials and returns null on 404", async () => {
    route(() => err("NOT_FOUND", 404));
    expect(await publicFetch("/v1/courses/x")).toBeNull();
    const init = vi.mocked(fetch).mock.calls[0][1] as RequestInit;
    expect(init.credentials).toBe("omit");
    const headers = new Headers(init.headers);
    expect(headers.get("authorization")).toBeNull();
    expect(headers.get("cookie")).toBeNull();
  });

  it("returns parsed JSON on 200 and throws ApiError on other failures", async () => {
    route(() => json(200, { id: 1 }));
    expect(await publicFetch("/v1/courses/x")).toEqual({ id: 1 });
    route(() => err("INTERNAL", 500));
    await expect(publicFetch("/v1/courses/x")).rejects.toMatchObject({ status: 500, code: "INTERNAL" });
  });
});
