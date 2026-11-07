import { apiMember } from "./support/api";
import { expect, newDevice, newMember, openAccountMenu, randomIp, signIn, test, trackToken } from "./support/test";
import { urls } from "./support/ports";

test("become creator shows Studio", async ({ page }) => {
  await newMember(page);
  await openAccountMenu(page);
  await expect(page.getByRole("menuitem", { name: "Studio" })).toHaveCount(0);
  await page.keyboard.press("Escape");

  await page.goto("/settings/creator");
  const submit = page.getByRole("button", { name: "Become a creator" });
  await expect(submit).toBeDisabled();
  await page.getByLabel("I accept the creator terms").check();
  await submit.click();
  await expect(page.getByRole("status")).toContainText("You are now a creator");

  await openAccountMenu(page);
  await expect(page.getByRole("menuitem", { name: "Studio" })).toBeVisible();
  await page.keyboard.press("Escape");

  // It sticks across a reload.
  await page.reload();
  await openAccountMenu(page);
  await expect(page.getByRole("menuitem", { name: "Studio" })).toBeVisible();
});

test("a notification preference sticks across a reload", async ({ page }) => {
  await newMember(page);
  await page.goto("/settings/notifications");
  const toggle = page.getByRole("switch", { name: "Offers and announcements in-app" });
  await expect(toggle).toBeVisible();
  const before = await toggle.getAttribute("aria-checked");
  await toggle.click();
  const after = before === "true" ? "false" : "true";
  await expect(toggle).toHaveAttribute("aria-checked", after);
  await page.reload();
  await expect(page.getByRole("switch", { name: "Offers and announcements in-app" })).toHaveAttribute("aria-checked", after);
});

test("blocked members and muted creators show in the lists and can be undone", async ({ page, playwright }) => {
  const token = trackToken(page);
  await newMember(page, "Blocker");
  const bob = await apiMember(playwright, "Blocked Bob");
  const mia = await apiMember(playwright, "Muted Mia");

  // The blocking and muting happen through the API, as if done from the creators' profiles in a later phase.
  const me = await playwright.request.newContext({
    baseURL: urls.api,
    extraHTTPHeaders: { authorization: `Bearer ${token()}`, "x-forwarded-for": randomIp() },
  });
  expect((await me.put(`/v1/blocks/${bob.handle}`)).ok()).toBeTruthy();
  expect((await me.put(`/v1/mutes/${mia.handle}`)).ok()).toBeTruthy();

  await page.goto("/settings/privacy");
  const blocked = page.getByRole("region", { name: "Blocked members" });
  const muted = page.getByRole("region", { name: "Muted creators" });
  await expect(blocked.getByText("Blocked Bob")).toBeVisible();
  await expect(blocked.getByText(`@${bob.handle}`)).toBeVisible();
  await expect(blocked.getByText("Muted Mia")).toHaveCount(0);
  await expect(muted.getByText("Muted Mia")).toBeVisible();
  await expect(muted.getByText("Blocked Bob")).toHaveCount(0);

  // Undo the block: the row leaves, stays gone after a reload, and the mute is untouched.
  await blocked.getByRole("button", { name: "Unblock Blocked Bob" }).click();
  await expect(blocked.getByText("No blocked members")).toBeVisible();
  await expect(blocked.getByText("Blocked Bob")).toHaveCount(0);
  await page.reload();
  await expect(blocked.getByText("No blocked members")).toBeVisible();
  await expect(muted.getByText("Muted Mia")).toBeVisible();

  await muted.getByRole("button", { name: "Unmute Muted Mia" }).click();
  await expect(muted.getByText("No muted creators")).toBeVisible();
  await page.reload();
  await expect(muted.getByText("No muted creators")).toBeVisible();
  await expect(blocked.getByText("No blocked members")).toBeVisible();

  // The server agrees.
  expect((await (await me.get("/v1/me/blocks")).json()).items).toEqual([]);
  expect((await (await me.get("/v1/me/mutes")).json()).items).toEqual([]);
  await me.dispose();
  await bob.call.dispose();
  await mia.call.dispose();
});

test("the devices list marks this device and shows no bulk sign-out with one device", async ({ page }) => {
  await newMember(page);
  await page.goto("/settings/sessions");
  const rows = page.getByRole("listitem").filter({ hasText: "Last active" });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("This device");
  await expect(page.getByRole("button", { name: "Sign out other devices" })).toHaveCount(0);
});

test("signing out the other devices ends a second session for real and keeps this one", async ({ page, browser, viewport }) => {
  const { email } = await newMember(page);

  // A second device signs in as the same member.
  const deviceB = await newDevice(browser, viewport ?? { width: 1280, height: 800 });
  const b = await deviceB.newPage();
  await signIn(b, email);
  await expect(b).toHaveURL(/\/home/);

  await page.goto("/settings/sessions");
  const rows = page.getByRole("listitem").filter({ hasText: "Last active" });
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Sign out other devices" }).click();
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("This device");
  await expect(page.getByRole("button", { name: "Sign out other devices" })).toHaveCount(0);

  // This device is still signed in, also after a reload.
  await page.reload();
  await expect(page).toHaveURL(/\/settings\/sessions/);
  await expect(rows).toHaveCount(1);

  // The other device has lost its access: its next page load cannot restore a session and sends it to sign-in.
  await b.goto("/settings/sessions");
  await expect(b).toHaveURL(/\/sign-in/);
  await expect(b.getByRole("heading", { name: "Sign in to Skiller" })).toBeVisible();
  await deviceB.close();
});
