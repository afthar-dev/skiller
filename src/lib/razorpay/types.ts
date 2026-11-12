import type { components } from "@/lib/api";

export type CheckoutStarted = components["schemas"]["CheckoutStarted"];
export type SubscriptionCheckout = components["schemas"]["SubscriptionCheckout"];

/** What Razorpay hands back after a successful payment; sent to `POST /v1/checkout/verify`. */
export type RazorpayResult = {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
};

/** What Razorpay hands back after a subscription's first payment. The plan is activated by the server on the webhook, not by this. */
export type RazorpaySubscriptionResult = {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
};

type RazorpayCommon = {
  key: string;
  name?: string;
  prefill?: { name?: string; email?: string };
  modal: { ondismiss: () => void };
};

/** An order: Razorpay wants the amount (integer paise, converted once in open.ts from the API's decimal string). */
export type RazorpayOrderOptions = RazorpayCommon & {
  order_id: string;
  amount: number;
  currency: string;
  handler: (response: RazorpayResult) => void;
};

/** A subscription: the plan and its amount live in the subscription the API created, so only its id goes in. */
export type RazorpaySubscriptionOptions = RazorpayCommon & {
  subscription_id: string;
  handler: (response: RazorpaySubscriptionResult) => void;
};

export type RazorpayOptions = RazorpayOrderOptions | RazorpaySubscriptionOptions;

export type RazorpayConstructor = {
  new (options: RazorpayOrderOptions): { open(): void };
  new (options: RazorpaySubscriptionOptions): { open(): void };
};
