import { codeAfter, enterCode, expect, mailCount, newDevice, newMember, openAccountMenu, signIn, signOutFromMenu, test, uniqueEmail } from "./support/test";

test("new user signs in, onboards, and stays signed in after reload", async ({ page }) => {
  await newMember(page, "Asha Rao");
  await expect(page.getByRole("heading", { name: "Welcome, Asha" })).toBeVisible();
  await page.reload();
  await expect(page).toHaveURL(/\/home/);
  await expect(page.getByRole("heading", { name: "Welcome, Asha" })).toBeVisible();
});

test("wrong code shows a message, then the right code works", async ({ page }) => {
  const email = uniqueEmail();
  await page.goto("/sign-in");
  await page.getByLabel("Email address").fill(email);
  const before = await mailCount(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  const code = await codeAfter(email, before);
  const wrong = code === "000000" ? "111111" : "000000";

  await enterCode(page, wrong);
  await expect(page.getByRole("alert").filter({ hasText: "not correct" })).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in\/code/);

  await enterCode(page, code);
  await expect(page).toHaveURL(/\/onboarding/);
});

test("signing out in one tab signs out the other", async ({ page, context }) => {
  await newMember(page);
  const other = await context.newPage();
  await other.goto("/home");
  await expect(other.getByRole("heading", { name: /^Welcome/ })).toBeVisible();

  await signOutFromMenu(page);
  await expect(page).toHaveURL(/\/$/);

  await expect(other).toHaveURL(/\/sign-in/);
  await expect(other.getByRole("heading", { name: "Sign in to Skiller" })).toBeVisible();
});

test("session revoked on another device redirects once to sign-in", async ({ page, browser, viewport }) => {
  const { email } = await newMember(page);

  // A second device signs in as the same member and revokes the first.
  const deviceB = await newDevice(browser, viewport ?? { width: 1280, height: 800 });
  const b = await deviceB.newPage();
  await signIn(b, email);
  await expect(b).toHaveURL(/\/home/);
  await b.goto("/settings/sessions");
  const rows = b.getByRole("listitem").filter({ hasText: "Last active" });
  await expect(rows).toHaveCount(2);
  await rows.filter({ hasNotText: "This device" }).getByRole("button", { name: /Revoke session/ }).click();
  await expect(rows).toHaveCount(1);

  // The first device notices on its next call and is sent to sign-in exactly once.
  const visits: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame() && frame.url().includes("/sign-in")) visits.push(frame.url());
  });
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Settings" }).click();
  await page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Devices" }).click();
  await expect(page).toHaveURL(/\/sign-in.*reason=signed-out/);
  await expect(page.getByRole("status")).toContainText("You were signed out");
  await page.waitForTimeout(1500);
  expect(visits).toHaveLength(1);

  // Back to a member page is gated again: the browser is sent to sign-in with that page to return to, not left on a spinner.
  await page.goBack();
  await expect(page).toHaveURL(/[/]sign-in[?]next=%2Fsettings/);
  await expect(page.getByRole("heading", { name: "Sign in to Skiller" })).toBeVisible();
  await deviceB.close();
});

test("revoking the current session signs this device out", async ({ page }) => {
  await newMember(page);
  await page.goto("/settings/sessions");
  const visits: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) visits.push(new URL(frame.url()).pathname);
  });
  await page.getByRole("button", { name: "Sign out of this device" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("link", { name: "Get started" })).toBeVisible();
  // It ended as a deliberate sign-out: no detour through the "you were signed out" page.
  expect(visits.filter((p) => p.startsWith("/sign-in"))).toHaveLength(0);

  await page.goto("/home");
  await expect(page).toHaveURL(/\/sign-in/);
});

test("?next=https://evil.example lands on /home", async ({ page, baseURL }) => {
  const email = uniqueEmail();
  await signIn(page, email, "https://evil.example");
  await expect(page).toHaveURL(/\/onboarding/);
  await page.getByLabel("Your name").fill("Next Tester");
  await page.getByLabel("Handle").fill(`nx_${Date.now().toString(36)}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page).toHaveURL(`${baseURL}/home`);

  // A returning member is held to the same rule.
  await signOutFromMenu(page);
  await signIn(page, email, "//evil.example/steal");
  await expect(page).toHaveURL(`${baseURL}/home`);
});
