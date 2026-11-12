"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { useSession } from "@/features/auth";
import { ApiError, api, unwrap } from "@/lib/api";
import { openRazorpaySubscription } from "@/lib/razorpay/open";
import { fetchMine, subscriptionKeys } from "./queries";
import type { MySubscription, SubscriptionChange, SubscriptionCheckout } from "./types";

/**
 * idle         ready
 * starting     asking the API to start the purchase or the change
 * paying       the Razorpay window is open
 * activating   paid; waiting for the server to hear from Razorpay and switch the plan
 * active       the plan is now the one chosen
 * confirming   paid, but the plan has not switched yet; it will, and the page shows it
 * scheduled    a downgrade is booked for the end of the period (no payment)
 */
export type PlanChangeState = "idle" | "starting" | "paying" | "activating" | "active" | "confirming" | "scheduled";

export type PlanTarget = { versionId: string; name: string };

const POLL_EVERY_MS = 2000;
const POLL_FOR_MS = 60_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Buys or changes a plan. With a subscription already (even the Free row) the change route decides between paying now (upgrade) and a
 * downgrade at the period end; without one the checkout route starts the first purchase. The browser never confirms a subscription
 * payment itself: after Razorpay closes it watches `GET /v1/subscriptions/me` until the server shows the plan.
 */
export function usePlanChange(mine: MySubscription) {
  const { me } = useSession();
  const queryClient = useQueryClient();
  const [state, setState] = useState<PlanChangeState>("idle");
  const [error, setError] = useState<unknown>(null);
  const [target, setTarget] = useState<PlanTarget | null>(null);
  const [effectiveAt, setEffectiveAt] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const busy = useRef(false);
  const alive = useRef(true);
  const rawEmail = (me?.user as { email?: unknown } | undefined)?.email;
  const name = me?.profile.displayName;
  const email = typeof rawEmail === "string" ? rawEmail : undefined;
  const subscriptionId = mine.subscriptionId;

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const start = useCallback(
    async (next: PlanTarget): Promise<void> => {
      if (busy.current) return;
      busy.current = true;
      const move = (s: PlanChangeState) => {
        if (alive.current) setState(s);
      };
      setTarget(next);
      setError(null);
      setClosed(false);
      setEffectiveAt(null);
      move("starting");
      try {
        let started: SubscriptionCheckout | Extract<SubscriptionChange, { effective: "ON_PAYMENT" }> | Extract<SubscriptionChange, { effective: "AT_PERIOD_END" }>;
        if (subscriptionId) {
          started = unwrap(await api.POST("/v1/subscriptions/{id}/change", { params: { path: { id: subscriptionId } }, body: { planVersionId: next.versionId } })) as SubscriptionChange;
        } else {
          started = unwrap(await api.POST("/v1/subscriptions/checkout", { body: { planVersionId: next.versionId } })) as SubscriptionCheckout;
        }
        if ("effective" in started && started.effective === "AT_PERIOD_END") {
          if (alive.current) setEffectiveAt(started.effectiveAt);
          move("scheduled");
          void queryClient.invalidateQueries({ queryKey: subscriptionKeys.me });
          return;
        }

        move("paying");
        const { subscriptionId: bought, razorpaySubscriptionId, keyId } = started as SubscriptionCheckout;
        const proof = await openRazorpaySubscription({ subscriptionId: bought, razorpaySubscriptionId, keyId }, { name, email });
        if (proof === "dismissed") {
          // The payment may have gone through just as the window closed: say so without claiming it, and look again.
          if (alive.current) setClosed(true);
          move("idle");
          void queryClient.invalidateQueries({ queryKey: subscriptionKeys.me });
          return;
        }

        move("activating");
        const began = Date.now();
        for (;;) {
          const latest = await fetchMine().catch(() => null);
          if (latest) {
            queryClient.setQueryData(subscriptionKeys.me, latest);
            if (latest.plan.versionId === next.versionId) {
              move("active");
              return;
            }
          }
          if (Date.now() - began >= POLL_FOR_MS || !alive.current) break;
          await sleep(POLL_EVERY_MS);
        }
        move("confirming");
      } catch (e) {
        if (alive.current) setError(e);
        move("idle");
        // A plan version that is no longer offered: the list has moved on.
        if (e instanceof ApiError && e.code === "PLAN_VERSION_SUPERSEDED") void queryClient.invalidateQueries({ queryKey: subscriptionKeys.plans });
      } finally {
        busy.current = false;
      }
    },
    [subscriptionId, queryClient, name, email],
  );

  return { start, state, error, target, effectiveAt, closed, busy: state === "starting" || state === "paying" || state === "activating" };
}
