import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { codeAfter, enterCode, expect, mailCount, newMember, test, uniqueEmail } from "./support/test";

// Contrast is measured on settled pixels (no entrance animations), in each colour scheme in turn.
test.use({ reducedMotion: "reduce" });

async function seriousIssues(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} scheme`, () => {
    test.use({ colorScheme: scheme });

    test("landing has no serious accessibility issues", async ({ page }) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await seriousIssues(page)).toEqual([]);
    });

    test("sign-in has no serious accessibility issues, also with its error showing", async ({ page }) => {
      await page.goto("/sign-in");
      await expect(page.getByLabel("Email address")).toBeVisible();
      expect(await seriousIssues(page)).toEqual([]);

      await page.getByLabel("Email address").fill("not an email");
      await page.getByRole("button", { name: "Email me a code" }).click();
      await expect(page.locator("[data-slot='form-message']")).toBeVisible();
      expect(await seriousIssues(page)).toEqual([]);
    });

    test("a wrong sign-in code shows an error that is readable", async ({ page }) => {
      const email = uniqueEmail();
      await page.goto("/sign-in");
      await page.getByLabel("Email address").fill(email);
      const before = await mailCount(email);
      await page.getByRole("button", { name: "Email me a code" }).click();
      const code = await codeAfter(email, before);
      await enterCode(page, code === "000000" ? "111111" : "000000");
      await expect(page.getByRole("alert").filter({ hasText: "not correct" })).toBeVisible();
      expect(await seriousIssues(page)).toEqual([]);
    });

    test("profile and settings have no serious accessibility issues", async ({ page }) => {
      const { handle } = await newMember(page);
      await page.goto(`/u/${handle}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await seriousIssues(page)).toEqual([]);

      for (const path of ["/settings", "/settings/profile", "/settings/sessions", "/settings/notifications", "/settings/privacy", "/settings/creator"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.waitForLoadState("networkidle");
        expect(await seriousIssues(page), path).toEqual([]);
      }
    });
  });
}
