import { randomBytes } from "node:crypto";
import type { Page } from "@playwright/test";
import type { ApiMember } from "./support/api";
import { answerStepUp, apiCreator, ok, randomPan } from "./support/creator";
import { ageOrder, endPayoutPause, holdPayoutAccountForReview } from "./support/db";
import { fakeCheckout } from "./support/fake-checkout";
import { fakeRazorpay } from "./support/fake-razorpay";
import { signUpTo } from "./support/learner";
import { urls } from "./support/ports";
import { seedPublishedCourse } from "./support/seed-course";
import { expect, mailCount, newDevice, signIn, test, trackToken } from "./support/test";

const payButton = (page: Page) => page.getByRole("button", { name: /^Pay/ });

/** The creator moves to the Pro plan the way the app does: Razorpay opens, the customer pays, Razorpay tells the backend. */
async function upgradeToPro(creator: ApiMember) {
  const plans = await (await ok(await creator.call.get("/v1/plans"), "plans")).json();
  const pro = plans.items.find((p: { key: string }) => p.key === "pro").versions.find((v: { interval: string }) => v.interval === "MONTH");
  const mine = await (await ok(await creator.call.get("/v1/subscriptions/me"), "my plan")).json();
  const started = await (
    await ok(
      mine.subscriptionId
        ? await creator.call.post(`/v1/subscriptions/${mine.subscriptionId}/change`, { data: { planVersionId: pro.id } })
        : await creator.call.post("/v1/subscriptions/checkout", { data: { planVersionId: pro.id } }),
      "start upgrade",
    )
  ).json();
  await fakeRazorpay(urls.razorpay).paySubscription(started.razorpaySubscriptionId);
  await expect
    .poll(async () => (await (await creator.call.get("/v1/subscriptions/me")).json()).plan.key, { timeout: 30_000 })
    .toBe("pro");
}

/** A learner buys the course in their own browser. Returns the order id. */
async function learnerBuys(browser: Parameters<typeof newDevice>[0], viewport: { width: number; height: number }, slug: string, coupon?: string) {
  const context = await newDevice(browser, viewport);
  const learner = await context.newPage();
  await fakeCheckout(learner);
  const token = trackToken(learner);
  await signUpTo(learner, `/courses/${slug}`);
  await learner.getByRole("button", { name: "Buy course" }).click();
  if (coupon) await learner.getByLabel("Coupon code (optional)").fill(coupon);
  await payButton(learner).click();
  await expect(learner.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 30_000 });
  const orders = await (await ok(await learner.request.get(`${urls.api}/v1/orders`, { headers: { authorization: `Bearer ${token()}` } }), "orders")).json();
  await context.close();
  return orders.items[0] as { id: string; [k: string]: unknown };
}

async function addBankAccount(page: Page, creator: ApiMember, holderName: string) {
  const form = page.getByRole("form", { name: "Add payout account" });
  await form.getByLabel("IFSC").fill("HDFC0001234");
  await form.getByLabel("Account number").fill(`5010${randomBytes(4).readUInt32BE().toString().padStart(10, "0")}`);
  await form.getByLabel("Name on the account").fill(holderName);
  await form.getByLabel("PAN").fill(randomPan());
  const before = await mailCount(creator.email);
  await form.getByRole("button", { name: "Save payout account" }).click();
  await answerStepUp(page, creator.email, before);
  await expect(page.getByRole("status").filter({ hasText: "Saved." })).toBeVisible();
}

test("a payout account under review keeps Withdraw off and says why", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Review Payee");
  await signIn(page, creator.email, "/studio/earnings");
  await expect(page.getByRole("heading", { name: "Earnings", exact: true })).toBeVisible();
  await addBankAccount(page, creator, "MISMATCH Holder");
  const account = page.getByRole("region", { name: "Payout account" });
  await expect(async () => {
    await page.reload();
    await expect(account.getByText("Verified")).toBeVisible();
  }).toPass({ timeout: 45_000 });
  // The bank knows this holder under another name, so the account is verified but held for review
  // (set directly: payouts are MANUAL by default, which runs no RazorpayX name check).
  holdPayoutAccountForReview(creator.id);
  await page.reload();
  await expect(account.getByText("Verified")).toBeVisible();
  await expect(page.getByRole("button", { name: "Withdraw" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Withdraw" })).toHaveAccessibleDescription(/under review/i);
  await expect(page.getByRole("note").filter({ hasText: "under review" })).toBeVisible();
  const payouts = await (await ok(await creator.call.get("/v1/wallet/payouts"), "payouts")).json();
  expect(payouts.items).toHaveLength(0);
  await creator.call.dispose();
});

test("a creator withdraws once even when Withdraw is tapped twice", async ({ page, browser, playwright, viewport }) => {
  const creator = await apiCreator(playwright, "Paid Creator");
  const course = await seedPublishedCourse({ price: "200000", lessons: ["article"], creator });
  const order = await learnerBuys(browser, viewport ?? { width: 1280, height: 800 }, course.slug);
  ageOrder(order.id);

  await signIn(page, creator.email, "/studio/earnings");
  await expect(page.getByRole("heading", { name: "Earnings", exact: true })).toBeVisible();
  await addBankAccount(page, creator, "Paid Creator");
  const account = page.getByRole("region", { name: "Payout account" });
  await expect(async () => {
    await page.reload();
    await expect(account.getByText("Verified")).toBeVisible();
  }).toPass({ timeout: 45_000 });
  // The 24 hour pause after setting an account would take a day.
  endPayoutPause(creator.id);
  await expect(async () => {
    await page.reload();
    await expect(page.getByRole("group", { name: "Available" })).not.toContainText("₹0");
    await expect(page.getByRole("button", { name: "Withdraw" })).toBeEnabled();
  }).toPass({ timeout: 45_000 });

  await page.getByLabel("Amount to withdraw (rupees)").fill("500");
  const before = await mailCount(creator.email);
  await page.getByRole("button", { name: "Withdraw" }).dblclick();
  await answerStepUp(page, creator.email, before);
  await expect(page.getByRole("status").filter({ hasText: "Withdrawal requested" })).toBeVisible({ timeout: 30_000 });

  const payouts = await (await ok(await creator.call.get("/v1/wallet/payouts"), "payouts")).json();
  expect(payouts.items).toHaveLength(1);
  expect(payouts.items[0].amountPaise).toBe("50000");
  await creator.call.dispose();
});

test("a creator upgrades the plan through Razorpay and then cancels it", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Plan Creator");
  const checkout = await fakeCheckout(page);
  await signIn(page, creator.email, "/settings/plan");
  await expect(page.getByRole("heading", { name: "Plan", exact: true })).toBeVisible();

  await page.getByRole("group", { name: "Pro" }).getByRole("button", { name: "Choose Pro" }).click();
  await expect(page.getByText("You are now on Pro.")).toBeVisible({ timeout: 60_000 });
  expect(checkout.opened.filter((o) => o.subscriptionId)).toHaveLength(1);
  await expect(page.getByRole("region", { name: "Your plan" })).toContainText(/Renews on/);

  await page.getByRole("button", { name: "Cancel plan" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel at the end of the period" }).click();
  await expect(page.getByText(/Your plan ends on/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancel plan" })).toHaveCount(0);
  const mine = await (await creator.call.get("/v1/subscriptions/me")).json();
  expect(mine.cancelAtPeriodEnd).toBe(true);
  await creator.call.dispose();
});

test("moving from Monthly to Yearly on the same plan is booked for the end of the period, with no payment", async ({ page, playwright }) => {
  const creator = await apiCreator(playwright, "Yearly Creator");
  await upgradeToPro(creator);
  const checkout = await fakeCheckout(page);
  await signIn(page, creator.email, "/settings/plan");
  await page.getByRole("button", { name: "Yearly" }).click();
  await page.getByRole("group", { name: "Pro" }).getByRole("button", { name: "Switch to yearly at the end of this period" }).click();
  await expect(page.getByText(/Your plan changes to Pro on/)).toBeVisible();
  expect(checkout.opened).toHaveLength(0);
  const mine = await (await creator.call.get("/v1/subscriptions/me")).json();
  expect(mine.scheduledPlanVersionId).toBeTruthy();
  await creator.call.dispose();
});

test("a creator makes a coupon and a learner uses it at checkout", async ({ page, browser, playwright, viewport }) => {
  const creator = await apiCreator(playwright, "Coupon Creator");
  await upgradeToPro(creator);
  const course = await seedPublishedCourse({ price: "100000", lessons: ["article"], creator });
  const code = `E2E${randomBytes(3).toString("hex").toUpperCase()}`;

  await signIn(page, creator.email, "/studio/coupons");
  const form = page.getByRole("form", { name: "New coupon" });
  await form.getByLabel("Code").fill(code);
  await form.getByLabel("Percent off", { exact: true }).last().fill("50");
  await form.getByRole("button", { name: "Create coupon" }).click();
  await expect(page.getByText(code).first()).toBeVisible();

  const order = await learnerBuys(browser, viewport ?? { width: 1280, height: 800 }, course.slug, code);
  // Half of Rs 1,000 plus whatever tax the order carries: the discount was taken.
  expect(JSON.stringify(order)).toContain("50000");
  await creator.call.dispose();
});
