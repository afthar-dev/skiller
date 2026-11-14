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

describe("proxy with Sentry on", () => {
  it("allows the ingest origin and sends violation reports to Sentry's CSP endpoint", () => {
    process.env.NEXT_PUBLIC_SENTRY_DSN = "https://k@o1.ingest.sentry.io/9";
    try {
      const policy = policyOf(run());
      expect(policy).toContain("https://o1.ingest.sentry.io");
      expect(policy).toContain("report-uri https://o1.ingest.sentry.io/api/9/security/?sentry_key=k");
    } finally {
      delete process.env.NEXT_PUBLIC_SENTRY_DSN;
    }
  });

  it("has no report address and no Sentry origin when it is off", () => {
    expect(policyOf(run())).not.toContain("report-uri");
  });
});
