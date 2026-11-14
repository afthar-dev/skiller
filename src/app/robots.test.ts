import { afterEach, describe, expect, it, vi } from "vitest";

const host = { value: "site.test" as string | null };
vi.mock("next/headers", () => ({ headers: async () => new Headers(host.value ? { host: host.value } : {}) }));

import robots from "./robots";

afterEach(() => {
  delete process.env.VERCEL_ENV;
  host.value = "site.test";
});

describe("robots.txt", () => {
  it("allows the site, hides the signed-in areas and names the sitemap index on the production host", async () => {
    process.env.VERCEL_ENV = "production";
    const r = await robots();
    expect(r.sitemap).toBe("http://site.test/sitemap.xml");
    expect(r.rules).toEqual({
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/studio", "/settings", "/messages", "/learn", "/learning", "/checkout", "/notifications", "/onboarding", "/sign-in"],
    });
  });

  it("disallows everything on a preview or staging host (a production build on another address)", async () => {
    process.env.VERCEL_ENV = "production";
    host.value = "skiller-git-feature.vercel.app";
    expect(await robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
  });

  it("disallows everything outside a production deployment, even on the site's own host", async () => {
    process.env.VERCEL_ENV = "preview";
    expect(await robots()).toEqual({ rules: { userAgent: "*", disallow: "/" } });
    delete process.env.VERCEL_ENV;
    expect((await robots()).sitemap).toBeUndefined();
  });
});
