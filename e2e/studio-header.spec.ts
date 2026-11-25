import { apiCreator } from "./support/creator";
import { expect, signIn, test } from "./support/test";

/** The Studio top bar carries the logo, a way back, the bell, the theme switch and the account button: on a 375 px phone it must still fit. */
test("the Studio top bar fits a 375 px screen", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Narrow Creator");
  await page.setViewportSize({ width: 375, height: 812 });
  await signIn(page, creator.email, "/studio");
  await expect(page.getByRole("link", { name: "Skiller Studio" })).toBeVisible();
  const widest = await page.evaluate(() =>
    Math.max(document.documentElement.scrollWidth, ...Array.from(document.querySelectorAll("header > div *")).map((e) => Math.ceil(e.getBoundingClientRect().right))),
  );
  expect(widest, "the Studio top bar is wider than a 375 px screen").toBeLessThanOrEqual(375);
});
