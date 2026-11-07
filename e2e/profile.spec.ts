import { apiMember } from "./support/api";
import { expect, newMember, test } from "./support/test";

test("edit profile and see it on the public page signed out", async ({ page, browser, request }) => {
  const { handle } = await newMember(page, "Priya Nair");
  await page.goto("/settings/profile");
  await page.getByLabel("Name", { exact: true }).fill("Priya N");
  await page.getByLabel("Headline").fill("Motion designer and teacher");
  await page.getByLabel("Location").fill("Kochi, India");
  await page.getByLabel("About").fill("I make short films about tea.");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Saved" })).toBeVisible();

  // A signed-out visitor sees it, and it is in the server-rendered HTML (no script needed).
  const html = await (await request.get(`/u/${handle}`)).text();
  expect(html).toContain("Motion designer and teacher");
  expect(html).toContain("Kochi, India");

  const visitor = await browser.newContext({ viewport: page.viewportSize() ?? undefined });
  const guest = await visitor.newPage();
  await guest.goto(`/u/${handle}`);
  await expect(guest.getByRole("heading", { level: 1, name: "Priya N" })).toBeVisible();
  await expect(guest.getByText("Motion designer and teacher")).toBeVisible();
  await expect(guest.getByText("Kochi, India")).toBeVisible();
  await expect(guest.getByText("I make short films about tea.")).toBeVisible();
  await expect(guest.getByRole("button", { name: "Follow" })).toBeVisible();
  await visitor.close();
});

test("unknown handle returns status 404", async ({ page }) => {
  const response = await page.goto("/u/nobody_here_0000");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "We could not find that page" })).toBeVisible();
});

test("follow then unfollow updates the count", async ({ page, playwright }) => {
  const target = await apiMember(playwright, "Famous Fiona");
  await newMember(page, "Fan");
  await page.goto(`/u/${target.handle}`);

  const followers = page.getByRole("link", { name: /\d+ followers?$/ });
  await expect(followers).toHaveText("0 followers");
  const follow = page.getByRole("button", { name: "Follow", exact: true });
  await expect(follow).toBeEnabled();
  await follow.click();
  await expect(page.getByRole("button", { name: "Following" })).toBeVisible();
  // Live: no reload in between.
  await expect(followers).toHaveText("1 follower");

  await page.reload();
  await expect(followers).toHaveText("1 follower");
  await expect(page.getByRole("button", { name: "Following" })).toBeVisible();

  await page.getByRole("button", { name: "Following" }).click();
  await expect(page.getByRole("button", { name: "Follow", exact: true })).toBeVisible();
  await expect(followers).toHaveText("0 followers");
  await page.reload();
  await expect(followers).toHaveText("0 followers");
  await target.call.dispose();
});
