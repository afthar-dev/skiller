import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  let n = 0;
  return { ...actual, newIdempotencyKey: () => `key-${++n}`, api: { POST: (...a: unknown[]) => post(...a), GET: (...a: unknown[]) => get(...a) } };
});
const openRazorpay = vi.fn();
vi.mock("@/lib/razorpay/open", () => ({ openRazorpay: (...a: unknown[]) => openRazorpay(...a) }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ me: { profile: { displayName: "Ada" }, user: { email: "ada@example.com" } } }) }));

import { useCheckout } from "./use-checkout";

const started = { orderId: "o1", razorpayOrderId: "order_R1", amountPaise: "44955", currency: "INR", keyId: "rzp_test" };
const proof = { razorpay_payment_id: "pay_1", razorpay_order_id: "order_R1", razorpay_signature: "sig" };
const created = { data: started, response: { status: 201 } };
const verified = (status: number, body: Record<string, unknown> = { orderId: "o1", status: "PAID" }) => ({ data: body, response: { status } });
const order = (status: string) => ({ data: { id: "o1", status }, response: { status: 200 } });
const apiFailure = (status: number, code: string, message = "m") => ({
  error: { error: { code, message, details: null }, requestId: "r1" },
  response: { status },
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{children}</QueryClientProvider>
);
const setup = () => renderHook(() => useCheckout({ type: "COURSE", id: "course-1" }), { wrapper });

const checkoutCalls = () => post.mock.calls.filter((c) => c[0] === "/v1/checkout");
const verifyCalls = () => post.mock.calls.filter((c) => c[0] === "/v1/checkout/verify");
const keyOf = (n: number) => (checkoutCalls()[n][1] as { headers: Record<string, string> }).headers["Idempotency-Key"];

beforeEach(() => {
  post.mockReset();
  get.mockReset();
  openRazorpay.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("useCheckout", () => {
  it("creates the order with an Idempotency-Key, opens Razorpay with the API's order and verifies the payment", async () => {
    post.mockImplementation(async (path: string) => (path === "/v1/checkout" ? created : verified(200)));
    openRazorpay.mockResolvedValue(proof);
    const { result } = setup();
    await act(() => result.current.start("SAVE10"));
    expect(post).toHaveBeenCalledWith("/v1/checkout", {
      body: { itemType: "COURSE", itemId: "course-1", couponCode: "SAVE10" },
      headers: { "Idempotency-Key": "key-1" },
    });
    expect(openRazorpay).toHaveBeenCalledWith(started, { name: "Ada", email: "ada@example.com" });
    expect(verifyCalls()[0][1]).toEqual({ body: { orderId: "o1", razorpayOrderId: "order_R1", razorpayPaymentId: "pay_1", signature: "sig" } });
    expect(result.current.state).toBe("success");
    expect(result.current.orderId).toBe("o1");
  });

  it("reuses the attempt key when Pay is retried after a network error", async () => {
    post.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(created);
    openRazorpay.mockResolvedValue("dismissed");
    const { result } = setup();
    await act(() => result.current.start());
    expect(result.current.state).toBe("idle");
    expect(result.current.error).toBeTruthy();
    await act(() => result.current.start());
    expect(checkoutCalls()).toHaveLength(2);
    expect(keyOf(0)).toBe(keyOf(1));
  });

  it("creates a new attempt key after reset()", async () => {
    post.mockResolvedValue(created);
    openRazorpay.mockResolvedValue("dismissed");
    const { result } = setup();
    await act(() => result.current.start());
    act(() => result.current.reset());
    await act(() => result.current.start());
    expect(keyOf(0)).not.toBe(keyOf(1));
  });

  it("ignores a second start() while one is in flight", async () => {
    let release!: (v: unknown) => void;
    post.mockImplementation(() => new Promise((r) => (release = r)));
    openRazorpay.mockResolvedValue("dismissed");
    const { result } = setup();
    let first!: Promise<void>;
    act(() => {
      first = result.current.start();
      void result.current.start();
      void result.current.start();
    });
    expect(checkoutCalls()).toHaveLength(1);
    release(created);
    await act(() => first);
    expect(checkoutCalls()).toHaveLength(1);
  });

  it("on verify 202 polls the order every 2 s and goes to success when it is paid", async () => {
    vi.useFakeTimers();
    post.mockImplementation(async (path: string) => (path === "/v1/checkout" ? created : verified(202, { orderId: "o1", status: "CREATED" })));
    openRazorpay.mockResolvedValue(proof);
    get.mockResolvedValueOnce(order("CREATED")).mockResolvedValueOnce(order("CREATED")).mockResolvedValue(order("PAID"));
    const { result } = setup();
    let done!: Promise<void>;
    act(() => {
      done = result.current.start();
    });
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(result.current.state).toBe("verifying");
    expect(get).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(1000));
    expect(get).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(get).toHaveBeenCalledTimes(2);
    await act(() => vi.advanceTimersByTimeAsync(2000));
    await act(() => done);
    expect(get).toHaveBeenCalledWith("/v1/orders/{id}", { params: { path: { id: "o1" } } });
    expect(result.current.state).toBe("success");
  });

  it("stops polling at 60 s with state 'confirming' and no error", async () => {
    vi.useFakeTimers();
    post.mockImplementation(async (path: string) => (path === "/v1/checkout" ? created : verified(202, { orderId: "o1", status: "CREATED" })));
    openRazorpay.mockResolvedValue(proof);
    get.mockResolvedValue(order("CREATED"));
    const { result } = setup();
    let done!: Promise<void>;
    act(() => {
      done = result.current.start();
    });
    await act(() => vi.advanceTimersByTimeAsync(59_000));
    expect(result.current.state).toBe("verifying");
    await act(() => vi.advanceTimersByTimeAsync(2_000));
    await act(() => done);
    expect(result.current.state).toBe("confirming");
    expect(result.current.error).toBeNull();
    const polls = get.mock.calls.length;
    expect(polls).toBeLessThanOrEqual(31);
    await act(() => vi.advanceTimersByTimeAsync(20_000));
    expect(get.mock.calls.length).toBe(polls);
    // Pay cannot be pressed again for an order that may already be paid.
    await act(() => result.current.start());
    expect(checkoutCalls()).toHaveLength(1);
  });

  it("on Razorpay dismiss returns to the sheet without calling verify", async () => {
    post.mockResolvedValue(created);
    openRazorpay.mockResolvedValue("dismissed");
    const { result } = setup();
    await act(() => result.current.start());
    expect(result.current.state).toBe("idle");
    expect(result.current.error).toBeNull();
    expect(verifyCalls()).toHaveLength(0);
    // Paying again is the same order, not a second one.
    await act(() => result.current.start());
    expect(keyOf(0)).toBe(keyOf(1));
  });

  it("retries verify once on a network error with the same payload", async () => {
    post.mockImplementation(async (path: string) => {
      if (path === "/v1/checkout") return created;
      if (verifyCalls().length === 1) throw new TypeError("Failed to fetch");
      return verified(200);
    });
    openRazorpay.mockResolvedValue(proof);
    const { result } = setup();
    await act(() => result.current.start());
    const calls = verifyCalls();
    expect(calls).toHaveLength(2);
    expect(calls[1][1]).toEqual(calls[0][1]);
    expect(result.current.state).toBe("success");
  });

  it("after verify failed twice keeps checking the order instead of showing an error that invites paying again", async () => {
    vi.useFakeTimers();
    post.mockImplementation(async (path: string) => {
      if (path === "/v1/checkout") return created;
      throw new TypeError("Failed to fetch");
    });
    openRazorpay.mockResolvedValue(proof);
    get.mockResolvedValue(order("PAID"));
    const { result } = setup();
    let done!: Promise<void>;
    act(() => {
      done = result.current.start();
    });
    await act(() => vi.advanceTimersByTimeAsync(2_500));
    await act(() => done);
    expect(verifyCalls()).toHaveLength(2);
    expect(result.current.state).toBe("success");
    expect(result.current.error).toBeNull();
  });

  it("shows the coupon error from the API, stays usable, and uses a new key for the next try", async () => {
    post.mockResolvedValueOnce(apiFailure(422, "COUPON_EXPIRED", "This coupon has expired")).mockResolvedValue(created);
    openRazorpay.mockResolvedValue("dismissed");
    const { result } = setup();
    await act(() => result.current.start("OLD"));
    expect(result.current.state).toBe("idle");
    expect(result.current.error).toMatchObject({ code: "COUPON_EXPIRED", status: 422 });
    expect(openRazorpay).not.toHaveBeenCalled();
    // The server stored the refusal under that key: the same key would replay it forever.
    await act(() => result.current.start("OLD"));
    expect(keyOf(0)).not.toBe(keyOf(1));
  });

  it("keeps the key when the same request is still being processed", async () => {
    post.mockResolvedValueOnce(apiFailure(409, "IDEMPOTENCY_IN_PROGRESS")).mockResolvedValue(created);
    openRazorpay.mockResolvedValue("dismissed");
    const { result } = setup();
    await act(() => result.current.start());
    await act(() => result.current.start());
    expect(keyOf(0)).toBe(keyOf(1));
  });

  it("uses a new key when the coupon changes, because the server refuses one key with two bodies", async () => {
    post.mockResolvedValue(created);
    openRazorpay.mockResolvedValue("dismissed");
    const { result } = setup();
    await act(() => result.current.start());
    await act(() => result.current.start("SAVE10"));
    expect(keyOf(0)).not.toBe(keyOf(1));
  });

  it("reports a payment the seller could not deliver instead of success", async () => {
    post.mockImplementation(async (path: string) =>
      path === "/v1/checkout" ? created : verified(200, { orderId: "o1", status: "PAID", fulfilment: "FAILED" }),
    );
    openRazorpay.mockResolvedValue(proof);
    const { result } = setup();
    await act(() => result.current.start());
    expect(result.current.state).toBe("idle");
    expect((result.current.error as Error).message).toMatch(/refund/i);
  });

  it("reports a failure to load the payment window and allows another try with the same key", async () => {
    post.mockResolvedValue(created);
    openRazorpay.mockRejectedValueOnce(new Error("script blocked")).mockResolvedValue("dismissed");
    const { result } = setup();
    await act(() => result.current.start());
    expect(result.current.state).toBe("idle");
    expect(result.current.error).toBeTruthy();
    await act(() => result.current.start());
    expect(keyOf(0)).toBe(keyOf(1));
  });
});
