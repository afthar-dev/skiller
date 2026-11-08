import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/headers", () => ({ headers: vi.fn() }));
import { headers } from "next/headers";
import { publicFetch, visitorIp } from "./server";

const ok = () => new Response(JSON.stringify({ ok: 1 }), { status: 200, headers: { "content-type": "application/json" } });
const lastInit = () => vi.mocked(fetch).mock.calls.at(-1)![1] as RequestInit & { next?: unknown };
const sent = () => new Headers(lastInit().headers);

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => ok()));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.mocked(headers).mockReset();
});

describe("publicFetch trusted-server headers", () => {
  it("sends X-Skiller-Server when the secret is set", async () => {
    vi.stubEnv("SSR_SHARED_SECRET", "s".repeat(32));
    await publicFetch("/v1/courses");
    expect(sent().get("x-skiller-server")).toBe("s".repeat(32));
  });
  it("omits X-Skiller-Server when no secret is set", async () => {
    vi.stubEnv("SSR_SHARED_SECRET", "");
    await publicFetch("/v1/courses");
    expect(sent().get("x-skiller-server")).toBeNull();
  });
  it("sends the client ip only when given", async () => {
    vi.stubEnv("SSR_SHARED_SECRET", "s".repeat(32));
    await publicFetch("/v1/courses");
    expect(sent().get("x-skiller-client-ip")).toBeNull();
    await publicFetch("/v1/courses", { clientIp: "203.0.113.9" });
    expect(sent().get("x-skiller-client-ip")).toBe("203.0.113.9");
  });
  it("never sends the client ip without the secret", async () => {
    vi.stubEnv("SSR_SHARED_SECRET", "");
    await publicFetch("/v1/courses", { clientIp: "203.0.113.9" });
    expect(sent().get("x-skiller-client-ip")).toBeNull();
  });
  it("never sends cookies or Authorization", async () => {
    await publicFetch("/v1/courses", { clientIp: "203.0.113.9" });
    expect(lastInit().credentials).toBe("omit");
    expect(sent().get("authorization")).toBeNull();
    expect(sent().get("cookie")).toBeNull();
  });
});

describe("publicFetch caching", () => {
  it("revalidates after 60 seconds by default, and takes revalidate and tags", async () => {
    await publicFetch("/v1/a");
    expect(lastInit().next).toEqual({ revalidate: 60 });
    await publicFetch("/v1/b", { revalidate: 300, tags: ["t"] });
    expect(lastInit().next).toEqual({ revalidate: 300, tags: ["t"] });
  });
  it("does not cache when revalidate is false-y dynamic", async () => {
    await publicFetch("/v1/c", { revalidate: 0 });
    expect(lastInit().next).toEqual({ revalidate: 0 });
    expect(lastInit().cache).toBeUndefined();
  });
  it("returns null on 404 and throws ApiError otherwise", async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response("{}", { status: 404 }));
    expect(await publicFetch("/v1/x")).toBeNull();
    vi.mocked(fetch).mockResolvedValueOnce(new Response(JSON.stringify({ error: { code: "INTERNAL", message: "x" } }), { status: 500 }));
    await expect(publicFetch("/v1/x")).rejects.toMatchObject({ status: 500 });
  });
});

describe("visitorIp", () => {
  it("returns the first x-forwarded-for entry", async () => {
    vi.mocked(headers).mockResolvedValue(new Headers({ "x-forwarded-for": " 203.0.113.9 , 10.0.0.1" }) as never);
    expect(await visitorIp()).toBe("203.0.113.9");
  });
  it("is undefined when absent, invalid, or headers are unavailable", async () => {
    vi.mocked(headers).mockResolvedValue(new Headers() as never);
    expect(await visitorIp()).toBeUndefined();
    vi.mocked(headers).mockResolvedValue(new Headers({ "x-forwarded-for": "not-an-ip" }) as never);
    expect(await visitorIp()).toBeUndefined();
    vi.mocked(headers).mockRejectedValue(new Error("outside request scope"));
    expect(await visitorIp()).toBeUndefined();
  });
});
