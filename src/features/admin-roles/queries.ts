"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type Role = components["schemas"]["Role"];
export type Permission = components["schemas"]["Permission"];

export const roleKeys = {
  all: ["admin", "roles"] as const,
  list: ["admin", "roles", "list"] as const,
  permissions: ["admin", "roles", "permissions"] as const,
};

export function useRoles(enabled = true) {
  return useQuery({ queryKey: roleKeys.list, enabled, queryFn: async () => unwrap(await api.GET("/v1/admin/roles")) });
}

export function usePermissionCatalog() {
  return useQuery({ queryKey: roleKeys.permissions, queryFn: async () => unwrap(await api.GET("/v1/admin/permissions")) });
}

export type NewRole = { key: string; name: string; scope: Role["scope"]; permissionKeys: string[] };
export type RolePatch = { name?: string; permissionKeys?: string[] };

export function useCreateRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: NewRole) => unwrap(await api.POST("/v1/admin/roles", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleKeys.all }),
  });
}

export function useUpdateRole(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: RolePatch) => unwrap(await api.PATCH("/v1/admin/roles/{id}", { params: { path: { id } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleKeys.all }),
  });
}

export function useDeleteRole() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => unwrap(await api.DELETE("/v1/admin/roles/{id}", { params: { path: { id } } })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: roleKeys.all }),
  });
}
