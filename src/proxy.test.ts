import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "./proxy";

const run = () => proxy(new NextRequest("http://site.test/courses"));
const policyOf = (res: Response) => res.headers.get("Content-Security-Policy") ?? res.headers.get("Content-Security-Policy-Report-Only") ?? "";

describe("proxy", () => {
  it("puts a fresh nonce in the policy and the request header on every request", () => {
    const a = run();
    const b = run();
    const nonceA = /'nonce-([^']+)'/.exec(policyOf(a))![1];
    const nonceB = /'nonce-([^']+)'/.exec(policyOf(b))![1];
    expect(nonceA).not.toBe(nonceB);
    expect(a.headers.get("x-middleware-request-x-nonce")).toBe(nonceA);
  });

  it("reports only, outside production, by default", () => {
    expect(run().headers.get("Content-Security-Policy-Report-Only")).toContain("script-src");
    expect(run().headers.get("Content-Security-Policy")).toBeNull();
  });
});
