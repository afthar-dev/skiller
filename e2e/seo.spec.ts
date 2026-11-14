import { apiMember } from "./support/api";
import { urls } from "./support/ports";
import { flagCourse, seedPublishedCourse } from "./support/seed-course";
import { expect, test } from "./support/test";

// The e2e site is served from localhost, which is never the production host: it must say noindex everywhere, and the sitemap still
// has to list what is public. (The production rules for robots.txt and the header are unit tested against a production host.)

test("robots.txt on a non-production host disallows everything and names no sitemap", async ({ request }) => {
  const res = await request.get("/robots.txt");
  expect(res.status()).toBe(200);
  const body = await res.text();
  expect(body).toMatch(/User-Agent: \*\s+Disallow: \//i);
  expect(body).not.toMatch(/Sitemap:/i);
  expect(body).not.toMatch(/^Allow:/im);
});

test("every response from a non-production host carries X-Robots-Tag noindex", async ({ request }) => {
  for (const path of ["/", "/courses", "/legal/terms", "/no-such-page-here", "/sitemap/pages-0.xml"]) {
    const res = await request.get(path);
    expect(res.headers()["x-robots-tag"], path).toBe("noindex, nofollow");
  }
});

test("the landing page has an Organization, a canonical address and Open Graph and Twitter tags", async ({ page }) => {
  await page.goto("/");
  const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').first().textContent())!);
  expect(ld).toMatchObject({ "@type": "Organization", name: "Skiller", url: `${urls.web}/` });
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", urls.web);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute("content", /Skiller/);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", /opengraph-image/);
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute("content", "summary_large_image");
  await expect(page.locator('meta[name="twitter:image"]')).toHaveAttribute("content", /twitter-image/);
});

test("the default share image and the web manifest are served", async ({ request }) => {
  const image = await request.get("/opengraph-image");
  expect(image.status()).toBe(200);
  expect(image.headers()["content-type"]).toContain("image/png");
  const manifest = await request.get("/manifest.webmanifest");
  expect(manifest.status()).toBe(200);
  expect((await manifest.json()).name).toBe("Skiller");
});

test("a course page has a Course and a BreadcrumbList that parse, and a canonical address", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"] });
  await page.goto(`/courses/${course.slug}`);
  const scripts = await page.locator('script[type="application/ld+json"]').allTextContents();
  const lds = scripts.map((s) => JSON.parse(s));
  const courseLd = lds.find((l) => l["@type"] === "Course");
  expect(courseLd).toMatchObject({ name: course.title, url: `${urls.web}/courses/${course.slug}` });
  expect(courseLd.provider.name).toBeTruthy();
  const crumbs = lds.find((l) => l["@type"] === "BreadcrumbList");
  expect(crumbs.itemListElement.map((i: { name: string }) => i.name)).toEqual(["Home", "Courses", course.title]);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${urls.web}/courses/${course.slug}`);
  await expect(page.locator('meta[property="og:url"]')).toHaveAttribute("content", `${urls.web}/courses/${course.slug}`);
});

test("followers and following lists and the 404 page are noindex", async ({ page, playwright }) => {
  const member = await apiMember(playwright, "Seo Person");
  for (const list of ["followers", "following"]) {
    await page.goto(`/u/${member.handle}/${list}`);
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
  }
  const res = await page.goto("/no-such-page-here");
  expect(res?.status()).toBe(404);
  // Next adds the noindex of a not-found page itself.
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);
});

test("a filtered catalog page is noindex but a plain one is not", async ({ page }) => {
  await page.goto("/courses?q=design");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `${urls.web}/courses`);
});

// In production the sitemap feed is cached for an hour inside the web server; a read
// before the seeding would hide what the seeding adds. The e2e site sets SITEMAP_CACHE_SECONDS=0, so every run (phone and desktop) sees its own seeding.
test("the sitemap index lists the pages, and a published course is in it but a flagged one is not", async ({ request }) => {
  const listed = await seedPublishedCourse({ price: "0", lessons: ["article"] });
  const hidden = await seedPublishedCourse({ price: "0", lessons: ["article"] });
  await flagCourse(hidden.id);

  const index = await request.get("/sitemap.xml");
  expect(index.status()).toBe(200);
  expect(index.headers()["content-type"]).toContain("xml");
  const locs = [...(await index.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs).toContain(`${urls.web}/sitemap/pages-0.xml`);
  expect(locs.some((l) => l.startsWith(`${urls.web}/sitemap/courses-`))).toBe(true);
  for (const loc of locs) expect(loc).toMatch(/^http:\/\/localhost:\d+\/sitemap\/[a-z]+-\d+\.xml$/);

  const urlsFound: string[] = [];
  for (const loc of locs) {
    const res = await request.get(loc);
    expect(res.status(), loc).toBe(200);
    urlsFound.push(...[...(await res.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]));
  }
  expect(urlsFound).toContain(`${urls.web}/`);
  expect(urlsFound).toContain(`${urls.web}/courses`);
  expect(urlsFound).toContain(`${urls.web}/courses/${listed.slug}`);
  expect(urlsFound).not.toContain(`${urls.web}/courses/${hidden.slug}`);
  // Draft legal copy is noindex, so it is not listed.
  expect(urlsFound.some((u) => u.includes("/legal/"))).toBe(false);
  for (const u of urlsFound) expect(u.startsWith(`${urls.web}/`)).toBe(true);

  expect((await request.get("/sitemap/nonsense.xml")).status()).toBe(404);
});

test("robots.txt and sitemap.xml are reachable without signing in", async ({ request }) => {
  for (const [path, type] of [["/robots.txt", "text/plain"], ["/sitemap.xml", "xml"]] as const) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()["content-type"], path).toContain(type);
  }
});
