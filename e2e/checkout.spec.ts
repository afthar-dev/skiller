import type { Page } from "@playwright/test";
import { withAdmin } from "./support/admin";
import { fakeCheckout } from "./support/fake-checkout";
import { fakeRazorpay } from "./support/fake-razorpay";
import { signUpTo } from "./support/learner";
import { urls } from "./support/ports";
import { seedPublishedCourse } from "./support/seed-course";
import { expect, newDevice, quietNetwork, test, trackToken } from "./support/test";

/** What the signed-in member's own API calls say, read with the bearer token the app is using. */
async function asMember(page: Page, token: () => string, path: string) {
  const res = await page.request.get(`${urls.api}${path}`, { headers: { authorization: `Bearer ${token()}` } });
  expect(res.ok(), `${path}: ${res.status()}`).toBeTruthy();
  return res.json();
}

const payButton = (page: Page) => page.getByRole("button", { name: /^Pay/ });

async function openSheet(page: Page) {
  await page.getByRole("button", { name: "Buy course" }).click();
  await expect(page.getByRole("dialog", { name: "Checkout" })).toBeVisible();
}

test("visitor searches, opens a course, signs in and buys it", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "49900", lessons: ["article", "quiz"] });
  const checkout = await fakeCheckout(page);
  const razorpay = fakeRazorpay(urls.razorpay);

  await page.goto("/courses");
  // The search index is filled by the worker a moment after the course is published.
  await expect
    .poll(async () => (await (await page.request.get(`${urls.api}/v1/courses?q=${course.word}`)).json()).items.length, { timeout: 20_000 })
    .toBeGreaterThan(0);
  await page.getByRole("searchbox", { name: "Search courses" }).fill(course.word);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/q=/);
  await page.getByRole("link", { name: course.title }).click();
  await expect(page.getByRole("heading", { level: 1, name: course.title })).toBeVisible();
  await expect(page).toHaveURL(`/courses/${course.slug}`);

  // Signed out, the button asks them to sign in and brings them back here.
  await page.getByRole("link", { name: "Sign in to buy" }).click();
  await expect(page).toHaveURL(/\/sign-in\?next=/);
  await signUpTo(page, `/courses/${course.slug}`);

  const token = trackToken(page);
  await openSheet(page);
  await payButton(page).click();

  // Paid once, and straight into the first lesson.
  await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 30_000 });
  await page.getByRole("link", { name: "Start the first lesson" }).click();
  await expect(page).toHaveURL(new RegExp(`/learn/${course.slug}/lessons/${course.lessons[0].id}`));
  await expect(page.getByRole("heading", { level: 1, name: "Reading 1" })).toBeVisible();

  expect(checkout.opened).toHaveLength(1);
  const orders = await asMember(page, token, "/v1/orders");
  expect(orders.items).toHaveLength(1);
  expect(orders.items[0].status).toBe("PAID");
  expect((await razorpay.orders()).filter((o) => o.id === checkout.opened[0].orderId)).toHaveLength(1);
});

test("double tap on Pay creates one order", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"] });
  const checkout = await fakeCheckout(page);
  checkout.slow(1500);
  await signUpTo(page, `/courses/${course.slug}`);
  const token = trackToken(page);

  await openSheet(page);
  await payButton(page).dblclick();
  await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 30_000 });

  expect(checkout.opened).toHaveLength(1);
  const orders = await asMember(page, token, "/v1/orders");
  expect(orders.items).toHaveLength(1);
  const learning = await asMember(page, token, "/v1/me/learning");
  expect(learning.items).toHaveLength(1);
});

test("dismissing Razorpay then paying again enrols once", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"] });
  const checkout = await fakeCheckout(page, ["dismiss"]);
  await signUpTo(page, `/courses/${course.slug}`);
  const token = trackToken(page);

  await openSheet(page);
  await payButton(page).click();
  // The window was closed without paying: the sheet is back, ready to try again, with a note on where a payment would show.
  await expect(page.getByRole("dialog", { name: "Checkout" })).toBeVisible();
  await expect(payButton(page)).toBeEnabled();
  await expect(page.getByRole("alert")).toHaveText(/appear in your Orders/);
  expect(checkout.opened).toHaveLength(1);

  await payButton(page).click();
  await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 30_000 });

  // Both attempts used the same order: the attempt key was kept.
  expect(checkout.opened).toHaveLength(2);
  expect(checkout.opened[1].orderId).toBe(checkout.opened[0].orderId);
  const orders = await asMember(page, token, "/v1/orders");
  expect(orders.items).toHaveLength(1);
  expect(orders.items[0].status).toBe("PAID");
  expect((await asMember(page, token, "/v1/me/learning")).items).toHaveLength(1);
});

test("a dropped connection during verify is retried and enrols once", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"] });
  const checkout = await fakeCheckout(page);
  await signUpTo(page, `/courses/${course.slug}`);
  const token = trackToken(page);

  // The first verify never gets an answer (the phone went into a tunnel); the app sends the same proof again.
  const proofs: string[] = [];
  await page.route("**/v1/checkout/verify", async (route) => {
    proofs.push(route.request().postData() ?? "");
    if (proofs.length === 1) return route.abort("connectionreset");
    return route.continue();
  });
  await openSheet(page);
  await payButton(page).click();
  await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 30_000 });

  expect(proofs).toHaveLength(2);
  expect(proofs[1]).toBe(proofs[0]);
  expect(checkout.opened).toHaveLength(1);
  const orders = await asMember(page, token, "/v1/orders");
  expect(orders.items).toHaveLength(1);
  expect(orders.items[0].status).toBe("PAID");
  expect((await asMember(page, token, "/v1/me/learning")).items).toHaveLength(1);
});

test("verify returning 202 shows confirming, then Orders shows paid", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"] });
  const checkout = await fakeCheckout(page, ["pay-uncaptured"]);
  const razorpay = fakeRazorpay(urls.razorpay);
  await signUpTo(page, `/courses/${course.slug}`);
  const token = trackToken(page);
  // The app polls the order for a minute; the page's clock jumps over that minute.
  await page.clock.install();

  await openSheet(page);
  await payButton(page).click();
  // Verify has answered 202 and the app is polling the order every 2 s.
  await expect.poll(() => checkout.payments.length).toBe(1);
  await expect(page.getByText("Confirming your payment")).toBeVisible();
  await page.waitForTimeout(500);
  await page.clock.fastForward(70_000);
  await expect(page.getByText("Payment received, confirming")).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Close" }).click();
  await expect(page.getByRole("button", { name: "Confirming payment" })).toBeVisible();

  // Later the bank captures the payment; Razorpay's webhook is what pays the order.
  await razorpay.capture(checkout.payments[0].paymentId);
  // The webhook is queued and handled by the worker a moment later; the orders list is read once when the page opens.
  await expect.poll(async () => (await asMember(page, token, "/v1/orders")).items[0].status, { timeout: 30_000 }).toBe("PAID");
  await page.goto("/settings/orders");
  await expect(page.getByText("Paid", { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.goto("/learning");
  await expect(page.getByRole("link", { name: course.title })).toBeVisible();
});

test("a declined attempt then a payment that is not captured yet does not say 'not charged' and never opens Razorpay twice", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"] });
  const checkout = await fakeCheckout(page, ["pay-uncaptured"]);
  const razorpay = fakeRazorpay(urls.razorpay);
  await signUpTo(page, `/courses/${course.slug}`);
  const token = trackToken(page);
  const release = checkout.hold();

  await openSheet(page);
  await payButton(page).click();
  await expect.poll(() => checkout.opened.length).toBe(1);
  // The card is declined inside the window: Razorpay's payment.failed webhook sets the order to FAILED.
  await razorpay.decline(checkout.opened[0].orderId!);
  await expect.poll(async () => (await asMember(page, token, "/v1/orders")).items[0]?.status, { timeout: 30_000 }).toBe("FAILED");
  // The buyer retries in the same window and the payment is authorized, not yet captured.
  release();
  await expect.poll(() => checkout.payments.length).toBe(1);
  await expect(page.getByText("Confirming your payment")).toBeVisible();
  // Let the app poll the FAILED order a few times: it must keep verifying, not fall back to a payable sheet.
  await page.waitForTimeout(5_000);
  await expect(page.getByText(/not been charged/i)).toHaveCount(0);
  await expect(payButton(page)).toHaveCount(0);

  // Now the bank captures it: the course unlocks and the success page opens.
  await razorpay.capture(checkout.payments[0].paymentId);
  await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 40_000 });
  expect(checkout.opened).toHaveLength(1);
  const orders = await asMember(page, token, "/v1/orders");
  expect(orders.items).toHaveLength(1);
  expect(orders.items[0].status).toBe("PAID");
});

test("free course enrols without checkout", async ({ page }) => {
  const course = await seedPublishedCourse({ price: "0", lessons: ["article"] });
  const checkout = await fakeCheckout(page);
  let scriptRequested = false;
  page.on("request", (r) => {
    if (r.url().includes("checkout.razorpay.com")) scriptRequested = true;
  });
  await signUpTo(page, `/courses/${course.slug}`);

  await page.getByRole("button", { name: "Enrol free" }).click();
  await expect(page.getByRole("heading", { name: "You are in" })).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: "Start the first lesson" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Reading 1" })).toBeVisible();

  expect(checkout.opened).toHaveLength(0);
  expect(scriptRequested).toBe(false);
  await page.goto("/learning");
  await expect(page.getByRole("link", { name: course.title })).toBeVisible();
});

test("refund within 7 days removes access and revokes the certificate", async ({ page, browser }) => {
  const course = await seedPublishedCourse({ price: "29900", lessons: ["article"] });
  await fakeCheckout(page);
  await signUpTo(page, `/courses/${course.slug}`, "Refunded Learner");
  const token = trackToken(page);
  const settled = quietNetwork(page);
  await openSheet(page);
  await payButton(page).click();
  await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 30_000 });

  // They ask for the refund while they have done nothing yet (that is what the 30% rule looks at)...
  await page.goto("/settings/orders");
  await page.getByRole("button", { name: "Request refund" }).click();
  await page.getByLabel("Why are you asking for a refund?").fill("Not what I expected");
  await page.getByRole("dialog").getByRole("button", { name: "Request refund" }).click();
  await expect(page.getByText("Refund requested")).toBeVisible();

  // ...and finish the course while finance is still deciding, which earns the certificate.
  await page.goto(`/learn/${course.slug}/lessons/${course.lessons[0].id}`);
  await page.getByRole("button", { name: "Mark complete" }).click();
  await expect(page.getByText("Completed", { exact: true })).toBeVisible();
  let code = "";
  await expect
    .poll(
      async () => {
        const certificates = (await asMember(page, token, "/v1/me/certificates")).items as { code: string; status: string }[];
        code = certificates[0]?.code ?? "";
        return certificates[0]?.status;
      },
      { timeout: 30_000 },
    )
    .toBe("VALID");

  // Finance approves (this needs a fresh step-up) and Razorpay reports the refund as processed.
  const orderId = (await asMember(page, token, "/v1/orders")).items[0].id as string;
  await withAdmin(
    async (admin) => {
      const list = await (await admin.get(`/v1/admin/refunds?orderId=${orderId}`)).json();
      expect(list.items).toHaveLength(1);
      const approved = await admin.post(`/v1/admin/refunds/${list.items[0].id}/approve`, { data: {} });
      expect(approved.ok(), await approved.text()).toBeTruthy();
    },
    { stepUp: true },
  );
  await expect.poll(async () => (await asMember(page, token, "/v1/orders")).items[0].status, { timeout: 30_000 }).toBe("REFUNDED");

  // No access any more: the lesson, My learning and the certificate agree.
  await page.goto(`/learn/${course.slug}/lessons/${course.lessons[0].id}`);
  await expect(page.getByText("You don't have access to this lesson")).toBeVisible();
  await page.goto("/learning");
  await expect(page.getByRole("heading", { name: "My learning" })).toBeVisible();
  await settled();
  await expect(page.getByRole("link", { name: course.title })).toHaveCount(0);

  const visitor = await newDevice(browser, page.viewportSize() ?? { width: 1280, height: 800 });
  const verify = await visitor.newPage();
  await verify.goto(`/certificates/${code}`);
  await expect(verify.getByRole("heading", { level: 1, name: "Revoked" })).toBeVisible();
  await visitor.close();
});
