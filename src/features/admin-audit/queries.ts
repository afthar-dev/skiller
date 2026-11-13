"use client";

import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type AuditEntry = components["schemas"]["AuditEntry"];
export type DeadEvent = components["schemas"]["OutboxDeadEvent"];

/** What the API can filter the audit log by. (It has no action or date filter.) */
export type AuditFilters = { actorId: string; targetType: string; targetId: string };

export function useAudit(filters: AuditFilters, cursor: string) {
  return useQuery({
    queryKey: ["admin", "audit", filters, cursor],
    queryFn: async () =>
      unwrap(
        await api.GET("/v1/admin/audit", {
          params: { query: { ...(cursor ? { cursor } : {}), ...(filters.actorId ? { actorId: filters.actorId } : {}), ...(filters.targetType ? { targetType: filters.targetType } : {}), ...(filters.targetId ? { targetId: filters.targetId } : {}) } },
        }),
      ),
  });
}

export function useDeadEvents(cursor: string) {
  return useQuery({
    queryKey: ["admin", "outbox", "dead", cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/outbox/dead", { params: { query: cursor ? { cursor } : {} } })),
  });
}
