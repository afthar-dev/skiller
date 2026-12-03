"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Schemas = components["schemas"];
export type AdminOrder = Schemas["AdminOrder"];
export type Refund = Schemas["Refund"];
export type Payout = Schemas["Payout"];
export type PayoutTransferDetails = Schemas["PayoutTransferDetails"];
export type PayoutAccount = Schemas["AdminPayoutAccount"];
export type Plan = Schemas["Plan"];
export type PlanVersion = Schemas["PlanVersion"];
export type Subscription = Schemas["AdminSubscription"];
export type Coupon = Schemas["Coupon"];
export type FinanceSummary = Schemas["FinanceSummary"];
export type ReconciliationRun = Schemas["ReconciliationRun"];

export const ORDER_STATUSES = ["CREATED", "PAID", "FAILED", "EXPIRED", "REFUNDED", "PARTIALLY_REFUNDED"] as const;
export const REFUND_STATUSES = ["REQUESTED", "APPROVED", "PROCESSING", "PROCESSED", "REJECTED", "FAILED"] as const;
export const PAYOUT_STATUSES = ["REQUESTED", "APPROVED", "PROCESSING", "PAID", "REJECTED", "REVERSED", "FAILED", "MANUAL_REVIEW"] as const;
export const SUBSCRIPTION_STATUSES = ["INCOMPLETE", "TRIALING", "ACTIVE", "PAST_DUE", "CANCELLED", "EXPIRED"] as const;

/** Only the filters that have a value are sent; the cursor goes with them. The values are checked by the API. */
function params(filters: Record<string, string>, cursor: string): never {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(filters)) if (v) out[k] = v;
  if (cursor) out.cursor = cursor;
  return out as never;
}

export const moneyKeys = { all: ["admin", "money"] as const };

export function useOrders(filters: Record<string, string>, cursor: string) {
  return useQuery({
    queryKey: [...moneyKeys.all, "orders", filters, cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/orders", { params: { query: params(filters, cursor) } })),
  });
}

export function useRefunds(filters: Record<string, string>, cursor: string) {
  return useQuery({
    queryKey: [...moneyKeys.all, "refunds", filters, cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/refunds", { params: { query: params(filters, cursor) } })),
  });
}

/** Approve or reject one refund. Success or failure, the lists are read again so they show the API's state. */
export function useDecideRefund() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, decision, note }: { id: string; decision: "approve" | "reject"; note?: string }) =>
      decision === "approve"
        ? unwrap(await api.POST("/v1/admin/refunds/{id}/approve", { params: { path: { id } } }))
        : unwrap(await api.POST("/v1/admin/refunds/{id}/reject", { params: { path: { id } }, body: note ? { note } : {} })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: moneyKeys.all }),
  });
}

export function usePayouts(filters: Record<string, string>, cursor: string) {
  return useQuery({
    queryKey: [...moneyKeys.all, "payouts", filters, cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/payouts", { params: { query: params(filters, cursor) } })),
  });
}

export function usePayout(id: string) {
  return useQuery({
    queryKey: [...moneyKeys.all, "payout", id],
    queryFn: async () => unwrap(await api.GET("/v1/admin/payouts/{id}", { params: { path: { id } } })),
  });
}

export type PayoutDecision =
  | { id: string; decision: "approve" }
  | { id: string; decision: "reject"; note?: string }
  | { id: string; decision: "resolve"; outcome: "PAID" | "RETURNED"; note: string }
  | { id: string; decision: "markPaid"; utr: string; note?: string }
  | { id: string; decision: "markFailed"; note: string };

export function useDecidePayout() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (d: PayoutDecision) => {
      const path = { id: d.id };
      if (d.decision === "approve") return unwrap(await api.POST("/v1/admin/payouts/{id}/approve", { params: { path } }));
      if (d.decision === "reject") return unwrap(await api.POST("/v1/admin/payouts/{id}/reject", { params: { path }, body: d.note ? { note: d.note } : {} }));
      if (d.decision === "markPaid") return unwrap(await api.POST("/v1/admin/payouts/{id}/mark-paid", { params: { path }, body: d.note ? { utr: d.utr, note: d.note } : { utr: d.utr } }));
      if (d.decision === "markFailed") return unwrap(await api.POST("/v1/admin/payouts/{id}/mark-failed", { params: { path }, body: { note: d.note } }));
      return unwrap(await api.POST("/v1/admin/payouts/{id}/resolve", { params: { path }, body: { outcome: d.outcome, note: d.note } }));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: moneyKeys.all }),
  });
}

/** The full account number / UPI id finance transfers a MANUAL payout to. Every read is audited by the API, so it is fetched only when shown. */
export function usePayoutTransferDetails(id: string, enabled: boolean) {
  return useQuery({
    queryKey: [...moneyKeys.all, "payout-transfer-details", id],
    queryFn: async () => unwrap(await api.GET("/v1/admin/payouts/{id}/transfer-details", { params: { path: { id } } })),
    enabled,
    staleTime: Infinity,
  });
}

export function usePayoutAccounts(filters: Record<string, string>, cursor: string) {
  return useQuery({
    queryKey: [...moneyKeys.all, "payout-accounts", filters, cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/payout-accounts", { params: { query: params(filters, cursor) } })),
  });
}

export function useClearFlag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, flag, note }: { id: string; flag: "DUPLICATE_PAN" | "NAME_MISMATCH"; note?: string }) =>
      unwrap(await api.POST("/v1/admin/payout-accounts/{id}/clear-flag", { params: { path: { id } }, body: note ? { flag, note } : { flag } })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: moneyKeys.all }),
  });
}

export function useFinanceSummary(range: { from: string; to: string }) {
  return useQuery({
    queryKey: [...moneyKeys.all, "summary", range],
    queryFn: async () => unwrap(await api.GET("/v1/admin/finance/summary", { params: { query: params(range, "") } })),
  });
}

export function useReconciliation(cursor: string) {
  return useQuery({
    queryKey: [...moneyKeys.all, "reconciliation", cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/finance/reconciliation", { params: { query: params({}, cursor) } })),
  });
}

export function useRunReconciliation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (date: string) => unwrap(await api.POST("/v1/admin/finance/reconciliation/run", { body: { date } })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...moneyKeys.all, "reconciliation"] }),
  });
}

export function usePlans() {
  return useQuery({ queryKey: [...moneyKeys.all, "plans"], queryFn: async () => unwrap(await api.GET("/v1/admin/plans")) });
}

export type PlanLimitsInput = {
  max_published_courses: number | null;
  storage_gb: number | null;
  reels_per_day: number | null;
  analytics_level: "basic" | "standard" | "advanced";
  creator_coupons: boolean;
  org_seats: number | null;
  max_active_gigs?: number | null;
};
export type PlanVersionBody = { pricePaise: string; interval: "MONTH" | "YEAR"; commissionBps: number; limits: PlanLimitsInput };

export function useCreatePlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: { key: string; name: string; audience: "CREATOR" | "ORG"; version: PlanVersionBody }) => unwrap(await api.POST("/v1/admin/plans", { body: body as never })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...moneyKeys.all, "plans"] }),
  });
}

export function useCreatePlanVersion() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ planId, body }: { planId: string; body: PlanVersionBody }) =>
      unwrap(await api.POST("/v1/admin/plans/{id}/versions", { params: { path: { id: planId } }, body: body as never })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...moneyKeys.all, "plans"] }),
  });
}

export function useSubscriptions(filters: Record<string, string>, cursor: string) {
  return useQuery({
    queryKey: [...moneyKeys.all, "subscriptions", filters, cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/subscriptions", { params: { query: params(filters, cursor) } })),
  });
}

export function useCoupons(filters: Record<string, string>, cursor: string) {
  return useQuery({
    queryKey: [...moneyKeys.all, "coupons", filters, cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/coupons", { params: { query: params(filters, cursor) } })),
  });
}

export type CouponInput = {
  code: string;
  kind: "PERCENT" | "FLAT";
  value: string;
  scope?: "ALL" | "SELLER" | "ITEM";
  ownerType?: "USER" | "ORG";
  ownerId?: string;
  itemType?: string;
  itemId?: string;
  maxUses?: number;
  expiresAt?: string;
};

export function useCreateCoupon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CouponInput) => unwrap(await api.POST("/v1/admin/coupons", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...moneyKeys.all, "coupons"] }),
  });
}

export function useUpdateCoupon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: { isActive?: boolean; maxUses?: number | null; expiresAt?: string | null } }) =>
      unwrap(await api.PATCH("/v1/admin/coupons/{id}", { params: { path: { id } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: [...moneyKeys.all, "coupons"] }),
  });
}

export function useDeleteCoupon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.DELETE("/v1/admin/coupons/{id}", { params: { path: { id } } })),
    onSettled: () => queryClient.invalidateQueries({ queryKey: [...moneyKeys.all, "coupons"] }),
  });
}
