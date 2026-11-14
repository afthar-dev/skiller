import type { RazorpayConstructor } from "./types";

const SRC = "https://checkout.razorpay.com/v1/checkout.js";

let pending: Promise<RazorpayConstructor> | null = null;

/** Loads Razorpay Checkout the first time it is needed (the checkout sheet opening), and only once. A failed load can be tried again. */
export function loadRazorpay(): Promise<RazorpayConstructor> {
  const ready = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
  if (ready) return Promise.resolve(ready);
  if (pending) return pending;
  pending = new Promise<RazorpayConstructor>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = SRC;
    script.async = true;
    const nonce = document.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content;
    if (nonce) script.nonce = nonce;
    script.onload = () => {
      const ctor = (window as unknown as { Razorpay?: RazorpayConstructor }).Razorpay;
      if (ctor) resolve(ctor);
      else {
        pending = null;
        script.remove();
        reject(new Error("The payment window did not start."));
      }
    };
    script.onerror = () => {
      pending = null;
      script.remove();
      reject(new Error("The payment window could not be loaded. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return pending;
}
