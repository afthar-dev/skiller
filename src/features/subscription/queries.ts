"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { MySubscription, PlanList } from "./types";

/** The same key the Studio screens read the plan from, so a change here reaches their limits at once. */
export const subscriptionKeys = { me: ["subscription", "me"] as const, plans: ["plans"] as const };

export const fetchMine = async () => unwrap(await api.GET("/v1/subscriptions/me")) as MySubscription;

export function usePlans() {
  return useQuery({ queryKey: subscriptionKeys.plans, queryFn: async () => unwrap(await api.GET("/v1/plans")) as PlanList });
}

/** Cancel at the end of the paid period; the answer is the subscription as it now stands. */
export function useCancelPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.POST("/v1/subscriptions/{id}/cancel", { params: { path: { id } } })) as MySubscription,
    onSuccess: (mine) => queryClient.setQueryData(subscriptionKeys.me, mine),
  });
}
