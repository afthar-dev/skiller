import { expect, test } from "@playwright/test";

/**
 * @smoke: read-only checks of a deployed site, for the owner to run against staging and production (see docs/deploy.md):
 *   E2E_BASE_URL=https://staging.example.com pnpm smoke
 *   E2E_BASE_URL=https://www.example.com E2E_EXPECT_INDEXABLE=1 pnpm smoke
 * Nothing is seeded, no account is made, nothing is written. It only reads public pages.
 */
const indexable = process.env.E2E_EXPECT_INDEXABLE === "1";

test.beforeAll(() => {
  if (!process.env.E2E_BASE_URL) throw new Error("Set E2E_BASE_URL to the site to check, for example https://staging.example.com");
});

test("@smoke the landing page loads with its heading and a call to action", async ({ page }) => {
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Learn it");
  await expect(page.getByRole("link", { name: /Start with your email/ })).toBeVisible();
});

test("@smoke the course catalog loads", async ({ page }) => {
  const res = await page.goto("/courses");
  expect(res?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});

test("@smoke a course page opens from the catalog", async ({ page }) => {
  await page.goto("/courses");
  const first = page.locator('a[href^="/courses/"]:not([href*="/category/"])').first();
  // A fresh deployment may have no published courses yet; the catalog's empty state is then the thing to see.
  if ((await first.count()) === 0) {
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    test.info().annotations.push({ type: "note", description: "no published course to open" });
    return;
  }
  await first.click();
  await expect(page).toHaveURL(/\/courses\/[^/]+$/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const ld = await page.locator('script[type="application/ld+json"]').allTextContents();
  expect(ld.map((t) => JSON.parse(t)["@type"])).toContain("Course");
});

test("@smoke the sign-in page loads", async ({ page }) => {
  const res = await page.goto("/sign-in");
  expect(res?.status()).toBe(200);
  await expect(page.getByLabel("Email address")).toBeVisible();
});

test("@smoke robots.txt", async ({ request }) => {
  const res = await request.get("/robots.txt");
  expect(res.status()).toBe(200);
  const body = await res.text();
  if (indexable) {
    expect(body).toMatch(/Sitemap: \S+\/sitemap\.xml/);
    expect(body).toMatch(/Disallow: \/admin/);
    expect(body).not.toMatch(/^Disallow: \/\s*$/m);
  } else {
    expect(body).toMatch(/^Disallow: \/\s*$/m);
  }
});

test("@smoke sitemap.xml is an index of sitemaps, and the first one lists addresses of this site", async ({ request, baseURL }) => {
  const res = await request.get("/sitemap.xml");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("xml");
  const index = await res.text();
  expect(index).toContain("<sitemapindex");
  const first = /<loc>([^<]+)<\/loc>/.exec(index)?.[1];
  expect(first).toBeTruthy();
  const page = await request.get(first!);
  expect(page.status()).toBe(200);
  const body = await page.text();
  expect(body).toContain("<urlset");
  expect(body).toContain(`<loc>${new URL(baseURL!).origin}/`);
});

test("@smoke the security headers are present", async ({ request }) => {
  const h = (await request.get("/")).headers();
  expect(h["content-security-policy"] ?? h["content-security-policy-report-only"], "Content-Security-Policy").toMatch(/script-src [^;]*'nonce-/);
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["permissions-policy"]).toBe("camera=(), microphone=(), geolocation=()");
  expect(h["cross-origin-opener-policy"]).toBe("same-origin-allow-popups");
  if (indexable) {
    expect(h["strict-transport-security"]).toContain("includeSubDomains");
    expect(h["x-robots-tag"]).toBeUndefined();
    expect(h["content-security-policy"], "production enforces the policy").toBeTruthy();
  } else {
    expect(h["x-robots-tag"]).toContain("noindex");
  }
});

test("@smoke a page that does not exist is a real 404", async ({ request }) => {
  expect((await request.get("/no-such-page-smoke-check")).status()).toBe(404);
});

test("@smoke the old app's addresses redirect permanently", async ({ request }) => {
  const res = await request.get("/login", { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(new URL(res.headers().location, "http://x").pathname).toBe("/sign-in");
});

test("@smoke source maps are not public", async ({ request }) => {
  const html = await (await request.get("/")).text();
  const scripts = [...html.matchAll(/<script[^>]+src="(\/_next\/static\/[^"]+\.js)"/g)].map((m) => m[1]);
  expect(scripts.length, "the landing page loads built scripts").toBeGreaterThan(0);
  for (const src of scripts.slice(0, 5)) {
    const res = await request.get(`${src}.map`);
    expect(res.status(), `${src}.map`).toBe(404);
  }
});
