"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { Coupon, CouponPage, NewCoupon } from "./types";

export const couponKeys = { mine: ["coupons", "mine"] as const };

export function useCoupons() {
  return useInfiniteQuery({
    queryKey: couponKeys.mine,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/coupons/mine", { params: { query: pageParam ? { cursor: pageParam } : {} } })) as CouponPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useCreateCoupon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: NewCoupon) => unwrap(await api.POST("/v1/coupons/mine", { body })) as Coupon,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: couponKeys.mine }),
  });
}

/** Switch on or off. A used coupon is never deleted; this is how it is stopped. */
export function useSwitchCoupon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => unwrap(await api.PATCH("/v1/coupons/mine/{id}", { params: { path: { id } }, body: { isActive } })) as Coupon,
    onSuccess: (updated) => {
      queryClient.setQueryData<{ pages: CouponPage[]; pageParams: unknown[] }>(couponKeys.mine, (old) =>
        old ? { ...old, pages: old.pages.map((page) => ({ ...page, items: page.items.map((c) => (c.id === updated.id ? updated : c)) })) } : old,
      );
    },
  });
}

export function useDeleteCoupon() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.DELETE("/v1/coupons/mine/{id}", { params: { path: { id } } })),
    // A coupon that was used meanwhile is still on the server: the list shows its true state either way.
    onSettled: () => queryClient.invalidateQueries({ queryKey: couponKeys.mine }),
  });
}
