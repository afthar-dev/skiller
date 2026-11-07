import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { expect, newMember, test } from "./support/test";

// Contrast is measured on settled pixels: no entrance animations, and a fixed colour scheme.
test.use({ reducedMotion: "reduce", colorScheme: "light" });

async function seriousIssues(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  return results.violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`);
}

test("landing has no serious accessibility issues", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  expect(await seriousIssues(page)).toEqual([]);
});

test("sign-in has no serious accessibility issues", async ({ page }) => {
  await page.goto("/sign-in");
  await expect(page.getByLabel("Email address")).toBeVisible();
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
