import { randomBytes } from "node:crypto";
import { test as base, expect, type Browser, type BrowserContext, type Page, type Request } from "@playwright/test";
import { violations, watchCsp } from "./csp";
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
  return watchCsp(await browser.newContext({ viewport, extraHTTPHeaders: { "x-forwarded-for": randomIp() } }));
}

export const test = base.extend<{ cspGuard: void }>({
  /**
   * Every spec imports this `test`, so every test runs with the policy watched: any securitypolicyviolation in any page, frame or
   * extra browser context fails it. Contexts a spec opens straight from `browser` are watched too.
   */
  cspGuard: [
    async ({ browser }, use) => {
      violations.length = 0;
      const original = browser.newContext.bind(browser);
      browser.newContext = async (...args: Parameters<typeof original>) => watchCsp(await original(...args));
      await use();
      browser.newContext = original;
      expect(violations, "The Content-Security-Policy blocked something the app needs").toEqual([]);
    },
    { auto: true },
  ],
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

/**
 * "Network idle" for a signed-in page. Playwright's own `networkidle` never comes there: every member page keeps the live message stream
 * open on purpose. Call this once the page exists; the returned function waits until nothing but that stream has been in flight for 500 ms.
 */
export function quietNetwork(page: Page): () => Promise<void> {
  const open = new Set<Request>();
  page.on("request", (r) => {
    if (!r.url().endsWith("/v1/conversations/stream")) open.add(r);
  });
  const done = (r: Request) => void open.delete(r);
  page.on("requestfinished", done);
  page.on("requestfailed", done);
  // A fetch the old page left running when it was replaced may never report an end; it is no longer the new page's business.
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) open.clear();
  });
  return async () => {
    let quietSince = Date.now();
    const deadline = Date.now() + 20_000;
    while (Date.now() - quietSince < 500) {
      if (Date.now() > deadline) throw new Error(`The page's requests did not settle. Still open: ${[...open].map((r) => r.url()).join(", ")}`);
      if (open.size > 0) quietSince = Date.now();
      await new Promise((r) => setTimeout(r, 100));
    }
  };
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
