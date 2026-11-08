import { loadRazorpay } from "./load";
import type { CheckoutStarted, RazorpayResult } from "./types";

export type { CheckoutStarted, RazorpayResult } from "./types";

/** The one place a paise string becomes a number, because Razorpay's script takes a number. Exact below 2^53; anything else is refused. */
function paiseToNumber(paise: string): number {
  const n = /^\d+$/.test(paise) ? Number(paise) : NaN;
  if (!Number.isSafeInteger(n)) throw new Error(`Invalid payment amount: ${paise}`);
  return n;
}

/**
 * Opens Razorpay Checkout for the order the API created. Resolves with the payment proof when the customer pays, or "dismissed" when
 * they close the window without paying. The order is the API's, passed through unchanged; the amount is its paise converted to an integer.
 */
export async function openRazorpay(started: CheckoutStarted, prefill: { name?: string; email?: string }): Promise<RazorpayResult | "dismissed"> {
  const amount = paiseToNumber(started.amountPaise);
  const Razorpay = await loadRazorpay();
  return new Promise((resolve) => {
    const checkout = new Razorpay({
      key: started.keyId,
      order_id: started.razorpayOrderId,
      amount,
      currency: started.currency,
      name: "Skiller",
      prefill,
      handler: (response) =>
        resolve({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_order_id: response.razorpay_order_id,
          razorpay_signature: response.razorpay_signature,
        }),
      modal: { ondismiss: () => resolve("dismissed") },
    });
    checkout.open();
  });
}
