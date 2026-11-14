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

describe("proxy and search engines", () => {
  const send = (host: string) => proxy(new NextRequest(`http://${host}/courses`, { headers: { host } }));

  it("sends noindex on every response from a host that is not the production site", () => {
    expect(send("localhost:3000").headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    process.env.VERCEL_ENV = "production";
    try {
      expect(send("skiller-git-x.vercel.app").headers.get("X-Robots-Tag")).toBe("noindex, nofollow");
    } finally {
      delete process.env.VERCEL_ENV;
    }
  });

  it("sends no noindex on the production site's own host", () => {
    process.env.VERCEL_ENV = "production";
    try {
      expect(send("site.test").headers.get("X-Robots-Tag")).toBeNull();
    } finally {
      delete process.env.VERCEL_ENV;
    }
  });
});

describe("proxy and the old app's token links", () => {
  const go = (path: string) => proxy(new NextRequest(`http://site.test${path}`));

  it.each(["/reset-password", "/reset-password/abc123", "/verify-email", "/verify-email/abc123", "/reset-password?token=abc123", "/verify-email/abc?token=zzz&email=a@b.co"])(
    "%s goes to /sign-in in one permanent hop, without the query",
    (path) => {
      const res = go(path);
      expect(res.status).toBe(308);
      expect(res.headers.get("location")).toBe("http://site.test/sign-in");
    },
  );

  it("leaves similar-looking pages alone", () => {
    for (const path of ["/reset-passwords", "/sign-in?token=x", "/courses/verify-email"]) expect(go(path).status).toBe(200);
  });
});
