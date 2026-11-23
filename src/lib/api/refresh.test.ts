import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getAccessToken, setAccessToken } from "./token";
import { onIdentityChanged, onSessionLost, refreshSession, resetRefreshForTests } from "./refresh";

/** An unsigned JWT-shaped token carrying only the subject, as the API issues (sub is the user id). */
const tokenFor = (sub: string) => `h.${btoa(JSON.stringify({ sub, sid: "s" })).replace(/=+$/, "")}.sig`;

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const raceBody = { error: { code: "REFRESH_RACE", message: "r", details: null }, requestId: "r" };

beforeEach(() => {
  resetRefreshForTests();
  setAccessToken(null);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("refreshSession", () => {
  it("is single-flight and stores the new token", async () => {
    const fetchMock = vi.fn(async () => json(200, { accessToken: "t1" }));
    vi.stubGlobal("fetch", fetchMock);
    const results = await Promise.all([refreshSession(), refreshSession(), refreshSession()]);
    expect(results).toEqual(["t1", "t1", "t1"]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBe("t1");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toMatch(/\/v1\/auth\/refresh$/);
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
  });

  it("retries on REFRESH_RACE after 300 ms and does not sign out", async () => {
    vi.useFakeTimers();
    const lost = vi.fn();
    onSessionLost(lost);
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json(409, raceBody))
      .mockResolvedValueOnce(json(200, { accessToken: "t2" }));
    vi.stubGlobal("fetch", fetchMock);
    const p = refreshSession();
    await vi.advanceTimersByTimeAsync(300);
    expect(await p).toBe("t2");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(lost).not.toHaveBeenCalled();
  });

  it("gives up after two REFRESH_RACE retries without signing out", async () => {
    vi.useFakeTimers();
    const lost = vi.fn();
    onSessionLost(lost);
    const fetchMock = vi.fn(async () => json(409, raceBody));
    vi.stubGlobal("fetch", fetchMock);
    const p = refreshSession().catch((e) => e);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await p).toMatchObject({ code: "REFRESH_RACE" });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(lost).not.toHaveBeenCalled();
  });

  it("signs out once on 401 and returns null", async () => {
    const lost = vi.fn();
    onSessionLost(lost);
    setAccessToken("old");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => json(401, { error: { code: "AUTH_SESSION_EXPIRED", message: "m", details: null }, requestId: "r" })),
    );
    expect(await Promise.all([refreshSession(), refreshSession()])).toEqual([null, null]);
    expect(lost).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
  });

  it("when another tab switched the account, the refresh hands back another user: no token is kept or returned, and listeners hear of it", async () => {
    const changed = vi.fn();
    const lost = vi.fn();
    onIdentityChanged(changed);
    onSessionLost(lost);
    setAccessToken(tokenFor("userA"));
    vi.stubGlobal("fetch", vi.fn(async () => json(200, { accessToken: tokenFor("userB") })));
    expect(await refreshSession()).toBeNull();
    expect(getAccessToken()).toBeNull();
    expect(changed).toHaveBeenCalledTimes(1);
    expect(lost).not.toHaveBeenCalled();
  });

  it("keeps a refreshed token of the same user", async () => {
    const changed = vi.fn();
    onIdentityChanged(changed);
    setAccessToken(tokenFor("userA"));
    const next = tokenFor("userA") + "2";
    vi.stubGlobal("fetch", vi.fn(async () => json(200, { accessToken: next })));
    expect(await refreshSession()).toBe(next);
    expect(changed).not.toHaveBeenCalled();
  });
});
