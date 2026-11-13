"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type Category = components["schemas"]["AdminCategory"];
export type CategoryInput = { name: string; position?: number; isActive?: boolean };

export const categoryKeys = { all: ["admin", "categories"] as const };

export function useCategories() {
  return useQuery({ queryKey: categoryKeys.all, queryFn: async () => unwrap(await api.GET("/v1/admin/course-categories")) });
}

export function useCreateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CategoryInput) => unwrap(await api.POST("/v1/admin/course-categories", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: categoryKeys.all }),
  });
}

export function useUpdateCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: Partial<CategoryInput> }) => unwrap(await api.PATCH("/v1/admin/course-categories/{id}", { params: { path: { id } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: categoryKeys.all }),
  });
}

export function useDeleteCategory() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.DELETE("/v1/admin/course-categories/{id}", { params: { path: { id } } })),
    // A category used meanwhile stays on the server; the list shows the truth either way.
    onSettled: () => queryClient.invalidateQueries({ queryKey: categoryKeys.all }),
  });
}
