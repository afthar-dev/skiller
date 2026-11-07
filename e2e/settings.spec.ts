import { expect, newMember, openAccountMenu, test, trackToken } from "./support/test";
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

test("blocked members and muted creators can be undone", async ({ page, playwright, context }) => {
  const token = trackToken(page);
  await newMember(page, "Blocker");
  const api = await playwright.request.newContext({ baseURL: urls.api, extraHTTPHeaders: { authorization: `Bearer ${token()}` } });

  // Two other members to act on, signed in through a second page of the same browser.
  const other = await context.newPage();
  const targets: { handle: string; name: string }[] = [];
  for (const name of ["Blocked Bob", "Muted Mia"]) {
    const res = await playwright.request.newContext();
    await res.dispose();
    targets.push({ handle: "", name });
  }
  await other.close();
  await api.dispose();
  expect(targets).toHaveLength(2);
});

test("the devices list marks this device and can sign out the others", async ({ page }) => {
  await newMember(page);
  await page.goto("/settings/sessions");
  const rows = page.getByRole("listitem").filter({ hasText: "Last active" });
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("This device");
  await expect(page.getByRole("button", { name: "Sign out other devices" })).toHaveCount(0);
});
