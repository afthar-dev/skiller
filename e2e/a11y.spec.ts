import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import { fakeCheckout } from "./support/fake-checkout";
import { signUpTo } from "./support/learner";
import { urls } from "./support/ports";
import { seedPublishedCourse } from "./support/seed-course";
import { codeAfter, enterCode, expect, mailCount, newMember, quietNetwork, test, trackToken, uniqueEmail } from "./support/test";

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

      const settled = quietNetwork(page);
      for (const path of ["/settings", "/settings/profile", "/settings/sessions", "/settings/notifications", "/settings/privacy", "/settings/creator"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await settled();
        expect(await seriousIssues(page), path).toEqual([]);
      }
    });

    test("catalog, course page and checkout sheet have no serious accessibility issues", async ({ page }) => {
      const course = await seedPublishedCourse({ price: "29900", lessons: ["article", "quiz"], freePreview: 1 });
      await fakeCheckout(page);
      await expect
        .poll(async () => (await (await page.request.get(`${urls.api}/v1/courses?q=${course.word}`)).json()).items.length, { timeout: 20_000 })
        .toBeGreaterThan(0);

      await page.goto(`/courses?q=${course.word}`);
      await expect(page.getByRole("link", { name: course.title })).toBeVisible();
      expect(await seriousIssues(page), "catalog").toEqual([]);

      await page.goto(`/courses/${course.slug}`);
      await expect(page.getByRole("heading", { level: 1, name: course.title })).toBeVisible();
      expect(await seriousIssues(page), "course page").toEqual([]);

      await signUpTo(page, `/courses/${course.slug}`);
      await page.getByRole("button", { name: "Buy course" }).click();
      await expect(page.getByRole("dialog", { name: "Checkout" })).toBeVisible();
      expect(await seriousIssues(page), "checkout sheet").toEqual([]);
    });

    test("lesson, quiz and certificate pages have no serious accessibility issues", async ({ page, browser }) => {
      const course = await seedPublishedCourse({ price: "0", lessons: ["article", "quiz"] });
      await signUpTo(page, `/courses/${course.slug}`);
      const token = trackToken(page);
      await page.getByRole("button", { name: "Enrol free" }).click();
      await page.getByRole("link", { name: "Start the first lesson" }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Reading 1" })).toBeVisible();
      expect(await seriousIssues(page), "article lesson").toEqual([]);

      await page.getByRole("button", { name: "Mark complete" }).click();
      await expect(page.getByText("Completed", { exact: true })).toBeVisible();
      await page.getByRole("link", { name: /Next lesson: Quiz 2/ }).click();
      await expect(page.getByRole("heading", { level: 1, name: "Quiz 2" })).toBeVisible();
      expect(await seriousIssues(page), "quiz lesson").toEqual([]);
      await page.getByLabel("Paris").check();
      await page.getByRole("button", { name: "Submit answers" }).click();
      await expect(page.getByText("You passed")).toBeVisible();

      let code = "";
      await expect
        .poll(async () => {
          const res = await page.request.get(`${urls.api}/v1/me/certificates`, { headers: { authorization: `Bearer ${token()}` } });
          code = ((await res.json()).items[0]?.code as string | undefined) ?? "";
          return code;
        }, { timeout: 30_000 })
        .not.toBe("");

      const visitor = await browser.newContext({ colorScheme: scheme, reducedMotion: "reduce" });
      const verify = await visitor.newPage();
      await verify.goto(`/certificates/${code}`);
      await expect(verify.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await seriousIssues(verify), "certificate page").toEqual([]);
      await visitor.close();
    });
  });
}
