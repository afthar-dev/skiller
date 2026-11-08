import { loadRazorpay } from "./load";
import type { CheckoutStarted, RazorpayResult } from "./types";

export type { CheckoutStarted, RazorpayResult } from "./types";

/**
 * Opens Razorpay Checkout for the order the API created. Resolves with the payment proof when the customer pays, or "dismissed" when
 * they close the window without paying. The amount and order are the API's, passed through unchanged.
 */
export async function openRazorpay(started: CheckoutStarted, prefill: { name?: string; email?: string }): Promise<RazorpayResult | "dismissed"> {
  const Razorpay = await loadRazorpay();
  return new Promise((resolve) => {
    const checkout = new Razorpay({
      key: started.keyId,
      order_id: started.razorpayOrderId,
      amount: started.amountPaise,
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
