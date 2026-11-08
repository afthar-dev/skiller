import { afterEach, describe, expect, it, vi } from "vitest";

afterEach(() => {
  document.head.querySelectorAll("script").forEach((s) => s.remove());
  delete (window as { Razorpay?: unknown }).Razorpay;
  vi.resetModules();
});

describe("loadRazorpay", () => {
  it("adds the script once and resolves with the constructor when it loads", async () => {
    const { loadRazorpay } = await import("./load");
    const a = loadRazorpay();
    const b = loadRazorpay();
    const scripts = document.head.querySelectorAll('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    expect(scripts).toHaveLength(1);
    class Fake {}
    (window as unknown as { Razorpay: unknown }).Razorpay = Fake;
    scripts[0].dispatchEvent(new Event("load"));
    await expect(a).resolves.toBe(Fake);
    await expect(b).resolves.toBe(Fake);
  });

  it("can be tried again after the script failed to load", async () => {
    const { loadRazorpay } = await import("./load");
    const first = loadRazorpay();
    document.head.querySelector("script")!.dispatchEvent(new Event("error"));
    await expect(first).rejects.toThrow(/payment/i);
    const second = loadRazorpay();
    expect(document.head.querySelectorAll("script")).toHaveLength(1);
    (window as unknown as { Razorpay: unknown }).Razorpay = class {};
    document.head.querySelector("script")!.dispatchEvent(new Event("load"));
    await expect(second).resolves.toBeTypeOf("function");
  });
});
