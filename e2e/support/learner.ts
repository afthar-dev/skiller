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
  await page.goto(next);
  return { email };
}
