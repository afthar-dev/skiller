import { apiMember } from "./support/api";
import { expect, signIn, test } from "./support/test";

/** The header carries the logo, the Courses and Gigs links, the theme switch and one account button: on a 375 px phone that must still fit. */
async function expectNoSideways(page: import("@playwright/test").Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("link", { name: "Gigs" }).first()).toBeVisible();
  const width = page.viewportSize()!.width;
  const widest = await page.evaluate(() => Math.max(document.documentElement.scrollWidth, ...Array.from(document.querySelectorAll("header *")).map((e) => Math.ceil(e.getBoundingClientRect().right))));
  expect(widest, `${path} is wider than the ${width} px screen`).toBeLessThanOrEqual(width);
}

test("the public header fits the screen when signed out", async ({ page }) => {
  for (const path of ["/", "/courses", "/gigs"]) await expectNoSideways(page, path);
});

test("the public header fits the screen when signed in", async ({ page, playwright }) => {
  const member = await apiMember(playwright, "Header Person");
  await signIn(page, member.email, "/courses");
  await expect(page.getByRole("link", { name: "Open Skiller" })).toBeVisible();
  for (const path of ["/courses", "/gigs"]) await expectNoSideways(page, path);
});
