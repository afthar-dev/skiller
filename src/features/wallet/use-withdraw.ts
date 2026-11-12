"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { createAttemptKeys } from "@/features/checkout";
import { ApiError, api, unwrap } from "@/lib/api";
import { walletKeys } from "./queries";
import type { Payout } from "./types";

/**
 * Asks to withdraw an amount of paise. One Idempotency-Key per attempt: the same request after a dropped connection or a 5xx keeps its
 * key (the server replays, never a second payout), and a refusal (4xx) or a success starts the next attempt with a new one.
 * The step-up code dialog is the API client's job: it asks, then sends this same request again with the same key.
 */
export function useWithdraw() {
  const queryClient = useQueryClient();
  const keys = useRef(createAttemptKeys());
  const busy = useRef(false);
  const alive = useRef(true);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState<Payout | null>(null);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const withdraw = useCallback(
    async (amountPaise: string): Promise<boolean> => {
      // A second tap while the first is on its way never sends a second request.
      if (busy.current) return false;
      busy.current = true;
      setPending(true);
      setError(null);
      setDone(null);
      try {
        const key = keys.current.keyFor(amountPaise);
        let payout: Payout;
        try {
          payout = unwrap(await api.POST("/v1/wallet/payouts", { body: { amountPaise }, headers: { "Idempotency-Key": key } })) as Payout;
        } catch (e) {
          // The server keeps a refusal under the key and replays it, so the next try needs a new key. A request still being processed is
          // the same attempt: keep the key.
          if (e instanceof ApiError && e.status < 500 && e.code !== "IDEMPOTENCY_IN_PROGRESS") keys.current.renew();
          throw e;
        }
        keys.current.renew();
        if (alive.current) setDone(payout);
        void queryClient.invalidateQueries({ queryKey: walletKeys.all });
        return true;
      } catch (e) {
        if (alive.current) setError(e);
        return false;
      } finally {
        busy.current = false;
        if (alive.current) setPending(false);
      }
    },
    [queryClient],
  );

  return { withdraw, pending, error, done };
}
