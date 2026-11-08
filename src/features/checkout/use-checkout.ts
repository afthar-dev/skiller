"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "@/features/auth";
import { ApiError, api, friendlyMessage, unwrap } from "@/lib/api";
import { openRazorpay } from "@/lib/razorpay/open";
import type { CheckoutStarted, RazorpayResult } from "@/lib/razorpay/types";
import { createAttemptKeys } from "./attempt-key";

export type CheckoutItem = { type: "COURSE"; id: string };

/**
 * idle        the sheet, ready for Pay (also after a refusal or a closed Razorpay window)
 * starting    creating the order
 * paying      the Razorpay window is open
 * verifying   the payment was made; the app is confirming it with the server
 * success     paid
 * confirming  the payment was made but the server has not confirmed it within a minute; Orders will show it
 */
export type CheckoutState = "idle" | "starting" | "paying" | "verifying" | "success" | "confirming";

const POLL_EVERY_MS = 2000;
const POLL_FOR_MS = 60_000;

/** An error whose own text is meant for the buyer (not an API error, which has its own friendly message). */
export class CheckoutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CheckoutError";
  }
}

export function checkoutMessage(error: unknown): string {
  if (error instanceof CheckoutError) return error.message;
  // Razorpay's script could not load: say that, not "could not reach the server".
  if (error instanceof Error && !(error instanceof ApiError) && !(error instanceof TypeError)) return error.message;
  return friendlyMessage(error);
}

/** A dropped connection or a 5xx: the call may or may not have reached the server, so trying again is right. */
const isTransient = (e: unknown) => !(e instanceof ApiError) || e.status >= 500;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Buys one item. `start(couponCode?)` creates the order (one Idempotency-Key per attempt, reused on every retry of it), opens
 * Razorpay, then verifies the payment. Review rule: never two orders or two charges from one attempt.
 */
export function useCheckout(item: CheckoutItem) {
  const { me } = useSession();
  const queryClient = useQueryClient();
  const [state, setState] = useState<CheckoutState>("idle");
  const [error, setError] = useState<unknown>(null);
  const [started, setStarted] = useState<CheckoutStarted | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);

  const keys = useRef(createAttemptKeys());
  const busy = useRef(false);
  const finished = useRef(false);
  const run = useRef(0);
  const alive = useRef(true);
  const rawEmail = (me?.user as { email?: unknown } | undefined)?.email;
  const prefillName = me?.profile.displayName;
  const prefillEmail = typeof rawEmail === "string" ? rawEmail : undefined;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const start = useCallback(
    async (couponCode?: string): Promise<void> => {
      // A second tap while the first is working, or after the payment was made, never starts another order.
      if (busy.current || finished.current) return;
      busy.current = true;
      const mine = ++run.current;
      const live = () => alive.current && run.current === mine;
      const move = (next: CheckoutState) => {
        if (live()) setState(next);
      };
      const succeed = () => {
        finished.current = true;
        move("success");
        void queryClient.invalidateQueries({ queryKey: ["me", "learning"] });
        void queryClient.invalidateQueries({ queryKey: ["orders"] });
      };

      setError(null);
      setState("starting");
      try {
        const code = couponCode?.trim() || undefined;
        const key = keys.current.keyFor(code ?? "");

        let order: CheckoutStarted;
        try {
          order = unwrap(
            await api.POST("/v1/checkout", {
              body: { itemType: item.type, itemId: item.id, ...(code ? { couponCode: code } : {}) },
              headers: { "Idempotency-Key": key },
            }),
          );
        } catch (e) {
          // The server stores a refusal (4xx) under the key and replays it, so the next try needs a new key. A request still being
          // processed is the same attempt: keep the key.
          if (e instanceof ApiError && e.status < 500 && e.code !== "IDEMPOTENCY_IN_PROGRESS") keys.current.renew();
          throw e;
        }
        if (!live()) return;
        setStarted(order);
        setOrderId(order.orderId);

        setState("paying");
        const proof = await openRazorpay(order, { name: prefillName, email: prefillEmail });
        if (proof === "dismissed") {
          move("idle");
          return;
        }

        setState("verifying");
        const outcome = await verify(order, proof);
        if (outcome === "paid") return succeed();
        if (outcome === "undeliverable") {
          move("idle");
          if (live()) setError(new CheckoutError("Your payment went through, but the course could not be unlocked. The money will be refunded to you automatically."));
          return;
        }
        // Not captured yet, or verify could not be reached twice: the order tells the truth.
        const result = await waitForPayment(order.orderId, live);
        if (result === "paid") succeed();
        else if (result === "failed") {
          move("idle");
          if (live()) setError(new CheckoutError("The payment did not go through. You have not been charged. You can try again."));
        } else if (result === "timeout") {
          finished.current = true;
          move("confirming");
        }
      } catch (e) {
        if (live()) {
          setError(e);
          setState("idle");
        }
      } finally {
        busy.current = false;
      }
    },
    [item.type, item.id, queryClient, prefillName, prefillEmail],
  );

  /** Start over: a new attempt key and a clean sheet. */
  const reset = useCallback(() => {
    run.current++;
    keys.current.renew();
    busy.current = false;
    finished.current = false;
    setState("idle");
    setError(null);
    setStarted(null);
    setOrderId(null);
  }, []);

  return { start, state, error, reset, started, orderId };
}

type VerifyOutcome = "paid" | "pending" | "undeliverable";

/** Verifies once more on a network error, with the same payload: verify is safe to repeat. */
async function verify(order: CheckoutStarted, proof: RazorpayResult): Promise<VerifyOutcome> {
  const body = {
    orderId: order.orderId,
    razorpayOrderId: proof.razorpay_order_id,
    razorpayPaymentId: proof.razorpay_payment_id,
    signature: proof.razorpay_signature,
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const result = await api.POST("/v1/checkout/verify", { body });
      const data = unwrap(result);
      if (result.response.status === 202) return "pending";
      return data.fulfilment === "FAILED" ? "undeliverable" : "paid";
    } catch (e) {
      if (!isTransient(e)) throw e;
    }
  }
  return "pending";
}

/** Polls the order every 2 s for up to 60 s. Network trouble while polling is not an answer: it just tries again. */
async function waitForPayment(orderId: string, live: () => boolean): Promise<"paid" | "failed" | "timeout" | "stopped"> {
  const began = Date.now();
  while (live()) {
    await sleep(POLL_EVERY_MS);
    if (!live()) break;
    try {
      const order = unwrap(await api.GET("/v1/orders/{id}", { params: { path: { id: orderId } } }));
      if (order.status === "PAID") return "paid";
      if (order.status === "FAILED" || order.status === "EXPIRED") return "failed";
    } catch {
      // Keep going until the minute is over.
    }
    if (Date.now() - began >= POLL_FOR_MS) return "timeout";
  }
  return "stopped";
}
