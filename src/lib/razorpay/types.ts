import type { components } from "@/lib/api";

export type CheckoutStarted = components["schemas"]["CheckoutStarted"];

/** What Razorpay hands back after a successful payment; sent to `POST /v1/checkout/verify`. */
export type RazorpayResult = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

export type RazorpayOptions = {
  key: string;
  order_id: string;
  /** Integer paise. Razorpay's script wants a number; the API's decimal string is converted once, in open.ts. */
  amount: number;
  currency: string;
  name?: string;
  prefill?: { name?: string; email?: string };
  handler: (response: RazorpayResult) => void;
  modal: { ondismiss: () => void };
};

export type RazorpayConstructor = new (options: RazorpayOptions) => { open(): void };
