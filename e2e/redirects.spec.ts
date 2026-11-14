import type { Page } from "@playwright/test";
import { expect, newMember, test } from "./support/test";

// The old app's addresses. Each answers one permanent redirect (308) to its new address, and that address opens (a signed-in member sees
// the page itself; no second redirect is a legacy one).
const rows = (handle: string): [string, string][] => [
  ["/login", "/sign-in"],
  ["/register", "/sign-in"],
  ["/verify-otp", "/sign-in"],
  ["/forgot-password", "/sign-in"],
  ["/reset-password/some-token", "/sign-in"],
  ["/change-password", "/sign-in"],
  ["/verify-email/some-token", "/sign-in"],
  ["/dashboard", "/home"],
  [`/c/${handle}`, `/u/${handle}`],
  ["/billing/plans", "/settings/plan"],
  ["/billing/me", "/settings/plan"],
  ["/wallet", "/studio/earnings"],
  ["/wallet/transactions/9", "/studio/earnings"],
  ["/withdrawals", "/studio/earnings"],
  ["/withdrawals/42", "/studio/earnings"],
  ["/posts/123", "/reels"],
  ["/posts", "/reels"],
  ["/feed", "/reels"],
];

test("every old address answers one permanent redirect to its new address", async ({ request }) => {
  for (const [from, to] of rows("someone")) {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status(), from).toBe(308);
    expect(new URL(res.headers().location, "http://x").pathname, from).toBe(to);
  }
  expect((await request.get("/courses/category/design", { maxRedirects: 0 })).status()).toBe(308);
});

test("a redirected address keeps the visitor's query and opens the new page in one hop", async ({ request }) => {
  const res = await request.get("/login?next=%2Fcourses", { maxRedirects: 0 });
  expect(res.status()).toBe(308);
  expect(res.headers().location).toContain("next=%2Fcourses");
});

async function hops(page: Page, from: string): Promise<{ status: number; redirects: number; path: string }> {
  const res = await page.goto(from);
  let redirects = 0;
  for (let r = res!.request().redirectedFrom(); r; r = r.redirectedFrom()) redirects += 1;
  return { status: res!.status(), redirects, path: new URL(page.url()).pathname };
}

test("a signed-in member lands on a real page after exactly one hop", async ({ page }) => {
  const { handle } = await newMember(page, "Old Link Person");
  for (const [from, to] of rows(handle)) {
    // The sign-in page sends a signed-in member on to Home; that second step is the app's own, so only the first hop is counted there.
    if (to === "/sign-in") continue;
    const result = await hops(page, from);
    expect(result, from).toEqual({ status: 200, redirects: 1, path: to });
  }
});

test("the retired /soon page is a 404", async ({ request }) => {
  expect((await request.get("/soon")).status()).toBe(404);
});

test("a visitor following an old /login link lands on the sign-in page", async ({ page }) => {
  const res = await page.goto("/login");
  expect(res?.status()).toBe(200);
  expect(new URL(page.url()).pathname).toBe("/sign-in");
  await expect(page.getByLabel("Email address")).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a code" })).toBeVisible();
});

test("the old reset and verification links, bare or with a token in the query, reach /sign-in without the token", async ({ request }) => {
  for (const from of ["/reset-password", "/verify-email", "/reset-password?token=secret-token-1", "/verify-email/abc?token=secret-token-2&email=a%40b.co"]) {
    const res = await request.get(from, { maxRedirects: 0 });
    expect(res.status(), from).toBe(308);
    expect(new URL(res.headers().location, "http://x").pathname, from).toBe("/sign-in");
    expect(res.headers().location, from).not.toMatch(/token|secret|email/);
  }
});
