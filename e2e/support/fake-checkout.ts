import type { Page } from "@playwright/test";
import { fakeRazorpay } from "./fake-razorpay";
import { urls } from "./ports";

/** What the next opened payment window does. */
export type Outcome = "pay" | "pay-uncaptured" | "dismiss";

const SCRIPT = `
window.Razorpay = function (options) {
  this.open = function () {
    window.__e2eRazorpay({ orderId: options.order_id, subscriptionId: options.subscription_id, amount: options.amount, key: options.key }).then(function (result) {
      if (result === "dismiss") options.modal.ondismiss();
      else options.handler(result);
    });
  };
};
`;

/**
 * Replaces Razorpay's checkout.js in this page with a stand-in that opens no window: when the app opens it, it pays the order at the
 * fake Razorpay (or dismisses it), as `outcomes` say, one per opening and "pay" once they run out.
 * `opened` lists every order the app asked to pay, so a test can tell how many times the window opened.
 */
export async function fakeCheckout(page: Page, outcomes: Outcome[] = []) {
  const script = [...outcomes];
  const opened: { orderId?: string; subscriptionId?: string; amount: number; key: string }[] = [];
  const payments: { paymentId: string; orderId: string }[] = [];
  let delayMs = 0;
  let gate: Promise<void> | null = null;
  const razorpay = fakeRazorpay(urls.razorpay);

  await page.exposeFunction("__e2eRazorpay", async (request: { orderId?: string; subscriptionId?: string; amount: number; key: string }) => {
    opened.push(request);
    if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
    if (gate) await gate;
    const outcome = script.shift() ?? "pay";
    if (outcome === "dismiss") return "dismiss";
    // A plan purchase opens the window for a subscription: it is charged once, and Razorpay tells the backend.
    if (request.subscriptionId) return razorpay.paySubscription(request.subscriptionId);
    const proof = await razorpay.pay(request.orderId!, outcome === "pay");
    payments.push({ paymentId: proof.razorpay_payment_id, orderId: request.orderId! });
    return proof;
  });
  await page.route("https://checkout.razorpay.com/v1/checkout.js", (route) => route.fulfill({ status: 200, contentType: "text/javascript", body: SCRIPT }));

  return {
    opened,
    payments,
    /** Outcomes for the windows still to open. */
    queue: (...next: Outcome[]) => script.push(...next),
    /** Makes the stand-in window take this long to answer, like a customer thinking. */
    /** Holds the next window answers until the returned function is called, like a customer who is still in the window. */
    hold: () => {
      let release!: () => void;
      gate = new Promise<void>((r) => (release = () => ((gate = null), r())));
      return release;
    },
    slow: (ms: number) => {
      delayMs = ms;
    },
  };
}
