import { randomBytes } from "node:crypto";
import { test as base, expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { codeAfter, mailCount, uniqueEmail } from "./mail";

export { codeAfter, expect, mailCount, uniqueEmail };

/**
 * The API trusts one proxy hop, so a made-up X-Forwarded-For gives every browser context its own client address.
 * That keeps the per-IP limits (20 sign-in codes per 15 minutes) from coupling unrelated tests.
 */
export function randomIp(): string {
  const b = randomBytes(3);
  return `10.${b[0]}.${b[1]}.${b[2]}`;
}

export async function newDevice(browser: Browser, viewport: { width: number; height: number }): Promise<BrowserContext> {
  return browser.newContext({ viewport, extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
}

export const test = base.extend({
  context: async ({ browser, viewport }, use) => {
    const context = await newDevice(browser, viewport ?? { width: 1280, height: 800 });
    await use(context);
    await context.close();
  },
});

/** Types a 6-digit code into the one-time-code field. */
export async function enterCode(page: Page, code: string) {
  await page.getByLabel("6-digit code").fill(code);
}

/** Signs in with an email code. Returns where a brand-new account lands (onboarding) or a returning one. */
export async function signIn(page: Page, email: string, next?: string) {
  await page.goto(next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in");
  await page.getByLabel("Email address").fill(email);
  const before = await mailCount(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await enterCode(page, await codeAfter(email, before));
}

/** Completes onboarding with a fresh handle and returns it. */
export async function onboard(page: Page, displayName = "Test Person") {
  await expect(page).toHaveURL(/\/onboarding/);
  const handle = `e2e_${randomBytes(5).toString("hex")}`;
  await page.getByLabel("Your name").fill(displayName);
  await page.getByLabel("Handle").fill(handle);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(/\/home/);
  return handle;
}

/** A brand-new member, signed in and onboarded. */
export async function newMember(page: Page, displayName = "Test Person") {
  const email = uniqueEmail();
  await signIn(page, email);
  const handle = await onboard(page, displayName);
  return { email, handle, displayName };
}

export async function openAccountMenu(page: Page) {
  await page.getByRole("button", { name: "Open account menu" }).click();
}

export async function signOutFromMenu(page: Page) {
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
}

/** The bearer token the app is using, read off its own API calls, so a test can call the API as that member. */
export function trackToken(page: Page): () => string {
  let token = "";
  page.on("request", (req) => {
    const auth = req.headers()["authorization"];
    if (auth?.startsWith("Bearer ")) token = auth.slice(7);
  });
  return () => {
    if (!token) throw new Error("The app has not made an authenticated call yet");
    return token;
  };
}
