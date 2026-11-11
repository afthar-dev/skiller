import { adminLock } from "./support/admin";
import { apiMember } from "./support/api";
import { SUPER_ADMIN_EMAIL, urls } from "./support/ports";
import { codeAfter, enterCode, expect, mailCount, randomIp, signIn, test, trackToken } from "./support/test";

// Both tests act as the one seeded super admin, so they run in order on one worker: side by side they would read each other's emailed codes.
test.describe.configure({ mode: "serial" });

// The course and refund flows also act as this admin and read the same mailbox for codes, so every test here holds the same lock they use.
let releaseAdmin: (() => void) | undefined;
test.beforeEach(async () => {
  releaseAdmin = await adminLock();
});
test.afterEach(() => {
  releaseAdmin?.();
});

// The access token of the admin session that has just passed step-up. The second test reuses it while the five-minute window is open.
let adminToken = "";

test("step-up dialog completes a protected action and repeats it", async ({ page }) => {
  const token = trackToken(page);
  await signIn(page, SUPER_ADMIN_EMAIL);
  await expect(page).toHaveURL(/\/(home|onboarding)/);
  await page.waitForFunction(() => Boolean(window.__skillerE2e));

  // The admin route answers 403 STEP_UP_REQUIRED; the app shows the dialog and replays the call once the code is right.
  const before = await mailCount(SUPER_ADMIN_EMAIL);
  const first = page.evaluate(() => window.__skillerE2e!.protectedAction());
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  await expect(dialog).toBeVisible();

  // A wrong code is a message, not a lost session.
  const code = await codeAfter(SUPER_ADMIN_EMAIL, before);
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
  adminToken = token();
});

test("a suspended member's profile is a real 404 that shows nothing of them", async ({ page, playwright }) => {
  expect(adminToken, "needs the admin session from the step-up test").not.toBe("");
  const member = await apiMember(playwright, "Suspended Sam");
  const headline = `Hidden headline ${member.handle}`;
  const edited = await member.call.patch("/v1/me/profile", { data: { headline }, headers: { "idempotency-key": member.handle } });
  expect(edited.ok()).toBeTruthy();

  // Public before. Checked on the API, not through the web app: the web app caches what it reads for a minute, and this test must
  // not leave a copy of the page behind that could outlive the suspension.
  const anon = await playwright.request.newContext({ baseURL: urls.api, extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  expect((await anon.get(`/v1/profiles/${member.handle}`)).status()).toBe(200);

  const admin = await playwright.request.newContext({
    baseURL: urls.api,
    extraHTTPHeaders: { authorization: `Bearer ${adminToken}`, "x-forwarded-for": randomIp() },
  });
  const suspended = await admin.post(`/v1/admin/users/${member.id}/suspend`, { data: { reason: "e2e: profile must disappear" } });
  expect(suspended.status(), await suspended.text()).toBe(200);

  expect((await anon.get(`/v1/profiles/${member.handle}`)).status()).toBe(404);
  expect((await anon.get(`/v1/profiles/${member.handle}/followers`)).status()).toBe(404);

  // The first time the web app sees this handle is after the suspension, so the answer cannot be a stale copy.
  const response = await page.goto(`/u/${member.handle}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
  const html = await (await page.request.get(`/u/${member.handle}`)).text();
  expect(html).not.toContain(headline);
  expect(html).not.toContain("Suspended Sam");

  await admin.dispose();
  await anon.dispose();
  await member.call.dispose();
});
