"use client";

import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/auth";
import { api, unwrap } from "@/lib/api";
import type { CurrentAccount, LedgerPage, PayoutPage, Wallet } from "./types";

export const walletKeys = {
  all: ["wallet"] as const,
  me: ["wallet", "me"] as const,
  account: ["wallet", "account"] as const,
  ledger: ["wallet", "ledger"] as const,
  payouts: ["wallet", "payouts"] as const,
};

function useSignedIn() {
  return useSession().status === "signedIn";
}

export function useWallet() {
  const enabled = useSignedIn();
  return useQuery({ queryKey: walletKeys.me, enabled, queryFn: async () => unwrap(await api.GET("/v1/wallet/me")) as Wallet });
}

export function usePayoutAccount() {
  const enabled = useSignedIn();
  return useQuery({ queryKey: walletKeys.account, enabled, queryFn: async () => unwrap(await api.GET("/v1/wallet/payout-account")) as CurrentAccount });
}

export function useLedger() {
  const enabled = useSignedIn();
  return useInfiniteQuery({
    queryKey: walletKeys.ledger,
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/wallet/ledger", { params: { query: pageParam ? { cursor: pageParam } : {} } })) as LedgerPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function usePayouts() {
  const enabled = useSignedIn();
  return useInfiniteQuery({
    queryKey: walletKeys.payouts,
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/wallet/payouts", { params: { query: pageParam ? { cursor: pageParam } : {} } })) as PayoutPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
