import { describe, expect, it } from "vitest";
import { buildCsp, toOrigins } from "./csp";

const base = {
  nonce: "abc123",
  apiOrigin: "https://api.skiller.example",
  mediaOrigins: ["https://media.skiller.example", "https://play.skiller.example/path/ignored"],
  storageOrigins: ["https://store.skiller.example"],
  sentryIngest: "https://o1.ingest.sentry.io",
  mode: "enforce" as const,
};

function directive(value: string, name: string): string[] {
  const found = value.split("; ").find((d) => d.startsWith(`${name} `));
  return found ? found.slice(name.length + 1).split(" ") : [];
}

describe("buildCsp", () => {
  it("never allows eval in a production build, and never unsafe-inline for scripts", () => {
    const { value } = buildCsp(base);
    expect(value).not.toContain("unsafe-eval");
    expect(directive(value, "script-src")).not.toContain("'unsafe-inline'");
  });

  it("script-src carries the nonce and strict-dynamic", () => {
    const scripts = directive(buildCsp(base).value, "script-src");
    expect(scripts).toContain("'nonce-abc123'");
    expect(scripts).toContain("'strict-dynamic'");
  });

  it("allows eval only in development", () => {
    expect(directive(buildCsp({ ...base, development: true }).value, "script-src")).toContain("'unsafe-eval'");
    expect(directive(buildCsp({ ...base, development: true }).value, "connect-src")).toContain("ws:");
    expect(directive(buildCsp(base).value, "connect-src")).not.toContain("ws:");
  });

  it("takes the API, media, storage and Sentry origins from its input only", () => {
    const connect = directive(buildCsp(base).value, "connect-src");
    expect(connect).toEqual(expect.arrayContaining(["https://api.skiller.example", "https://media.skiller.example", "https://play.skiller.example", "https://store.skiller.example", "https://o1.ingest.sentry.io"]));
    const bare = buildCsp({ nonce: "n", apiOrigin: "https://api.other.example", mediaOrigins: [], mode: "enforce" }).value;
    expect(bare).not.toContain("skiller.example");
    expect(bare).not.toContain("sentry.io");
  });

  it("reduces origins to scheme and host, and drops anything that is not an http(s) URL", () => {
    expect(toOrigins(["https://a.example/x/y?z=1", "javascript:alert(1)", "not a url", "", undefined, "http://localhost:9000"])).toEqual(["https://a.example", "http://localhost:9000"]);
  });

  it("lets Razorpay checkout load, draw its frame and talk to its API", () => {
    const { value } = buildCsp(base);
    expect(directive(value, "script-src")).toContain("https://checkout.razorpay.com");
    expect(directive(value, "frame-src")).toEqual(expect.arrayContaining(["https://api.razorpay.com", "https://checkout.razorpay.com"]));
    expect(directive(value, "connect-src")).toContain("https://api.razorpay.com");
  });

  it("lets any Razorpay host serve images, frames and calls, but scripts and styles stay on their own rules", () => {
    const { value } = buildCsp(base);
    for (const name of ["img-src", "connect-src", "frame-src"]) expect(directive(value, name)).toContain("https://*.razorpay.com");
    expect(directive(value, "script-src")).not.toContain("https://*.razorpay.com");
    expect(directive(value, "style-src")).not.toContain("https://*.razorpay.com");
  });

  it("lets hls.js play from the media host (blob worker, blob media, segment fetches)", () => {
    const { value } = buildCsp(base);
    expect(directive(value, "worker-src")).toContain("blob:");
    expect(directive(value, "media-src")).toEqual(expect.arrayContaining(["blob:", "https://media.skiller.example"]));
  });

  it("cannot be framed and allows no plugins or foreign base", () => {
    const { value } = buildCsp(base);
    expect(directive(value, "frame-ancestors")).toEqual(["'none'"]);
    expect(directive(value, "object-src")).toEqual(["'none'"]);
    expect(directive(value, "base-uri")).toEqual(["'self'"]);
  });

  it("names the enforcing header in enforce mode and the report-only one in report-only mode", () => {
    expect(buildCsp(base).header).toBe("Content-Security-Policy");
    expect(buildCsp({ ...base, mode: "report-only" }).header).toBe("Content-Security-Policy-Report-Only");
  });

  it("adds report-uri and upgrade-insecure-requests only when asked", () => {
    expect(buildCsp(base).value).not.toMatch(/report-uri|upgrade-insecure/);
    const value = buildCsp({ ...base, reportUri: "https://o1.ingest.sentry.io/api/2/security/?sentry_key=k", upgradeInsecure: true }).value;
    expect(value).toContain("report-uri https://o1.ingest.sentry.io/api/2/security/?sentry_key=k");
    expect(value).toContain("upgrade-insecure-requests");
  });
});
