import { SUPER_ADMIN_EMAIL } from "./support/ports";
import { enterCode, expect, latestCode, signIn, test } from "./support/test";

test("step-up dialog completes a protected action and repeats it", async ({ page }) => {
  await signIn(page, SUPER_ADMIN_EMAIL);
  await expect(page).toHaveURL(/\/(home|onboarding)/);
  const signInCode = await latestCode(SUPER_ADMIN_EMAIL);
  await page.waitForFunction(() => Boolean(window.__skillerE2e));

  // The admin route answers 403 STEP_UP_REQUIRED; the app shows the dialog and replays the call once the code is right.
  const first = page.evaluate(() => window.__skillerE2e!.protectedAction());
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toBeVisible();

  // A wrong code is a message, not a lost session.
  const code = await latestCode(SUPER_ADMIN_EMAIL, signInCode);
  await enterCode(page, code === "000000" ? "111111" : "000000");
  await expect(dialog.getByRole("alert")).toBeVisible();
  await expect(page).not.toHaveURL(/\/sign-in/);

  await enterCode(page, code);
  expect((await first).status).toBe(200);
  await expect(dialog).toBeHidden();

  // Step-up lasts five minutes: the same action again goes straight through.
  const second = await page.evaluate(() => window.__skillerE2e!.protectedAction());
  expect(second.status).toBe(200);
  await expect(dialog).toBeHidden();
});
