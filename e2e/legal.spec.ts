import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "./support/test";

const docs = [
  { slug: "terms", title: "Terms of Use", link: "Terms" },
  { slug: "privacy", title: "Privacy Policy", link: "Privacy" },
  { slug: "refunds", title: "Refund Policy", link: "Refunds" },
  { slug: "grievance", title: "Grievance Officer", link: "Grievance officer" },
];

test("the footer opens each legal page, which shows its title, date and the draft banner, and is noindex", async ({ page }) => {
  for (const { slug, title, link } of docs) {
    await page.goto("/courses");
    await page.getByRole("navigation", { name: "Legal" }).getByRole("link", { name: link }).click();
    await expect(page).toHaveURL(new RegExp(`/legal/${slug}$`));
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByText(/Last updated/)).toBeVisible();
    await expect(page.getByRole("note")).toHaveText("Draft, not yet reviewed");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  }
});

test("an unknown legal page is a 404", async ({ request }) => {
  expect((await request.get("/legal/cookies")).status()).toBe(404);
});

test("the footer fits a 375 px screen", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/courses");
  const footer = page.getByRole("contentinfo");
  await footer.scrollIntoViewIfNeeded();
  for (const name of ["Terms", "Privacy", "Refunds", "Grievance officer"]) await expect(footer.getByRole("link", { name })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} scheme`, () => {
    test.use({ colorScheme: scheme, reducedMotion: "reduce" });

    test("the legal pages have no serious accessibility issues", async ({ page }) => {
      for (const { slug } of docs) {
        await page.goto(`/legal/${slug}`);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await expect(page.locator("html")).toHaveClass(scheme === "dark" ? /dark/ : /^(?!.*dark)/);
        const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        const bad = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), slug).toEqual([]);
      }
    });
  });
}
