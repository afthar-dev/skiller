"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type AdminUserRow = components["schemas"]["AdminUserRow"];
export type AdminUserDetail = components["schemas"]["AdminUserDetail"];

export const USER_STATUSES = ["ACTIVE", "SUSPENDED", "DELETED"] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

export type UserFilters = { q: string; status: UserStatus | ""; role: string };

/** The API refuses a search shorter than two characters, so a one-letter box is not sent. */
export const MIN_SEARCH = 2;

export const userKeys = {
  all: ["admin", "users"] as const,
  list: (filters: UserFilters, cursor: string) => ["admin", "users", "list", filters, cursor] as const,
  detail: (id: string) => ["admin", "users", "detail", id] as const,
};

export function useAdminUsers(filters: UserFilters, cursor: string) {
  const q = filters.q.trim();
  return useQuery({
    queryKey: userKeys.list(filters, cursor),
    queryFn: async () =>
      unwrap(
        await api.GET("/v1/admin/users", {
          params: { query: { ...(cursor ? { cursor } : {}), ...(q.length >= MIN_SEARCH ? { q } : {}), ...(filters.status ? { status: filters.status } : {}), ...(filters.role ? { role: filters.role } : {}) } },
        }),
      ),
  });
}

export function useAdminUser(id: string) {
  return useQuery({ queryKey: userKeys.detail(id), queryFn: async () => unwrap(await api.GET("/v1/admin/users/{id}", { params: { path: { id } } })) });
}

function useRefreshUser(id: string) {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: userKeys.all }).then(() => queryClient.invalidateQueries({ queryKey: userKeys.detail(id) }));
}

export function useSuspendUser(id: string) {
  const refresh = useRefreshUser(id);
  return useMutation({
    mutationFn: async (reason: string) => unwrap(await api.POST("/v1/admin/users/{id}/suspend", { params: { path: { id } }, body: { reason } })),
    onSuccess: refresh,
  });
}

export function useUnsuspendUser(id: string) {
  const refresh = useRefreshUser(id);
  return useMutation({
    mutationFn: async () => unwrap(await api.POST("/v1/admin/users/{id}/unsuspend", { params: { path: { id } } })),
    onSuccess: refresh,
  });
}

export function useRevokeSessions(id: string) {
  const refresh = useRefreshUser(id);
  return useMutation({
    mutationFn: async () => unwrap(await api.POST("/v1/admin/users/{id}/revoke-sessions", { params: { path: { id } } })),
    onSuccess: refresh,
  });
}

export function useGrantRole(id: string) {
  const refresh = useRefreshUser(id);
  return useMutation({
    mutationFn: async (body: { roleKey: string; expiresAt?: string }) => unwrap(await api.POST("/v1/admin/users/{id}/roles", { params: { path: { id } }, body })),
    onSuccess: refresh,
  });
}

export function useRevokeRole(id: string) {
  const refresh = useRefreshUser(id);
  return useMutation({
    mutationFn: async (userRoleId: string) => unwrap(await api.DELETE("/v1/admin/users/{id}/roles/{userRoleId}", { params: { path: { id, userRoleId } } })),
    onSuccess: refresh,
  });
}
