import { describe, expect, it } from "vitest";
import { nonProductionAssetRules, securityHeaders } from "./headers";

const get = (headers: ReturnType<typeof securityHeaders>, key: string) => headers.find((h) => h.key === key)?.value;

describe("securityHeaders", () => {
  it("sets the fixed headers everywhere", () => {
    const h = securityHeaders(false);
    expect(get(h, "X-Content-Type-Options")).toBe("nosniff");
    expect(get(h, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(get(h, "Permissions-Policy")).toBe("camera=(), microphone=(), geolocation=()");
    expect(get(h, "Cross-Origin-Opener-Policy")).toBe("same-origin-allow-popups");
    expect(get(h, "Strict-Transport-Security")).toBeUndefined();
  });

  it("adds two-year HSTS with subdomains in production only", () => {
    expect(get(securityHeaders(true), "Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
  });
});

describe("nonProductionAssetRules", () => {
  it("marks built assets, optimized images and the favicon noindex outside production", () => {
    const rules = nonProductionAssetRules(false);
    expect(rules.map((r) => r.source)).toEqual(["/_next/:path*", "/favicon.ico"]);
    for (const rule of rules) expect(rule.headers).toEqual([{ key: "X-Robots-Tag", value: "noindex, nofollow" }]);
  });

  it("adds nothing on the production deployment", () => {
    expect(nonProductionAssetRules(true)).toEqual([]);
  });
});
