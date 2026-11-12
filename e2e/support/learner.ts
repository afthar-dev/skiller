import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import { expect, signIn, uniqueEmail } from "./test";

/** Signs a brand-new member in on the way to `next` and completes onboarding, which then lands on `next`. */
export async function signUpTo(page: Page, next: string, displayName = "Test Learner") {
  const email = uniqueEmail();
  await signIn(page, email, next);
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Your name").fill(displayName);
  await page.getByLabel("Handle").fill(`e2e_${randomBytes(5).toString("hex")}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL((url) => url.pathname === next.split("?")[0]);
  return { email };
}

/** Signs a brand-new member in and leaves them at `next` without choosing a name (they skip onboarding). */
export async function signInWithoutName(page: Page, next: string) {
  const email = uniqueEmail();
  await signIn(page, email, next);
  await expect(page).toHaveURL(/\/onboarding/);
  // Let the new page finish restoring its session before the test navigates again. Each load rotates the refresh cookie on the server;
  // leaving while that call is in flight drops the new cookie, and the next page then presents the old one and is told REFRESH_RACE.
  const restored = page.waitForResponse((res) => res.url().endsWith("/v1/auth/refresh") && res.request().method() === "POST");
  await page.goto(next);
  await restored;
  return { email };
}
