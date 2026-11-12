import { beforeEach, describe, expect, it, vi } from "vitest";

const loadRazorpay = vi.fn();
vi.mock("./load", () => ({ loadRazorpay: () => loadRazorpay() }));

import { openRazorpay, openRazorpaySubscription } from "./open";

const started = { orderId: "o1", razorpayOrderId: "order_R1", amountPaise: "49950", currency: "INR", keyId: "rzp_test_key" };

type Options = Record<string, unknown> & { handler: (r: unknown) => void; modal: { ondismiss: () => void } };
let options: Options;
const open = vi.fn();

beforeEach(() => {
  open.mockReset();
  loadRazorpay.mockReset();
  loadRazorpay.mockResolvedValue(
    class {
      constructor(o: Options) {
        options = o;
      }
      open = open;
      on = vi.fn();
    },
  );
});

describe("openRazorpay", () => {
  it("passes the order the API made, verbatim, and opens the checkout", async () => {
    const result = openRazorpay(started, { name: "Ada", email: "ada@example.com" });
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    expect(options).toMatchObject({
      key: "rzp_test_key",
      order_id: "order_R1",
      amount: 49950,
      currency: "INR",
      prefill: { name: "Ada", email: "ada@example.com" },
    });
    options.handler({ razorpay_payment_id: "pay_1", razorpay_order_id: "order_R1", razorpay_signature: "sig", extra: "x" });
    await expect(result).resolves.toEqual({ razorpay_payment_id: "pay_1", razorpay_order_id: "order_R1", razorpay_signature: "sig" });
  });

  it("passes the amount as an integer number and refuses a value that is not exact paise", async () => {
    const result = openRazorpay(started, {});
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    expect(typeof options.amount).toBe("number");
    options.modal.ondismiss();
    await result;
    for (const bad of ["499.50", "-5", "", "9007199254740993", "abc"]) {
      await expect(openRazorpay({ ...started, amountPaise: bad }, {})).rejects.toThrow("Invalid payment amount");
    }
  });

  it("resolves 'dismissed' when the customer closes the window", async () => {
    const result = openRazorpay(started, {});
    await vi.waitFor(() => expect(open).toHaveBeenCalled());
    options.modal.ondismiss();
    await expect(result).resolves.toBe("dismissed");
  });

  it("rejects when the script cannot be loaded", async () => {
    loadRazorpay.mockRejectedValue(new Error("script blocked"));
    await expect(openRazorpay(started, {})).rejects.toThrow("script blocked");
  });

  describe("subscription checkout", () => {
    const sub = { subscriptionId: "s1", razorpaySubscriptionId: "sub_R1", keyId: "rzp_test_key" };

    it("opens with the API's subscription id instead of an order and no amount", async () => {
      const result = openRazorpaySubscription(sub, { name: "Ada", email: "ada@example.com" });
      await vi.waitFor(() => expect(open).toHaveBeenCalled());
      expect(options).toMatchObject({ key: "rzp_test_key", subscription_id: "sub_R1", prefill: { name: "Ada", email: "ada@example.com" } });
      expect(options).not.toHaveProperty("order_id");
      expect(options).not.toHaveProperty("amount");
      options.handler({ razorpay_payment_id: "pay_1", razorpay_subscription_id: "sub_R1", razorpay_signature: "sig", extra: "x" });
      await expect(result).resolves.toEqual({ razorpay_payment_id: "pay_1", razorpay_subscription_id: "sub_R1", razorpay_signature: "sig" });
    });

    it("resolves 'dismissed' when the window is closed", async () => {
      const result = openRazorpaySubscription(sub, {});
      await vi.waitFor(() => expect(open).toHaveBeenCalled());
      options.modal.ondismiss();
      await expect(result).resolves.toBe("dismissed");
    });
  });
});
