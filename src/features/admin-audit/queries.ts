"use client";

import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type AuditEntry = components["schemas"]["AuditEntry"];
export type DeadEvent = components["schemas"]["OutboxDeadEvent"];

/** What the API filters the audit log by: actor, target, exact action, and an inclusive range of IST days (YYYY-MM-DD). */
export type AuditFilters = { actorId: string; targetType: string; targetId: string; action: string; from: string; to: string };

export function useAudit(filters: AuditFilters, cursor: string) {
  return useQuery({
    queryKey: ["admin", "audit", filters, cursor],
    queryFn: async () =>
      unwrap(
        await api.GET("/v1/admin/audit", {
          params: { query: { ...(cursor ? { cursor } : {}), ...Object.fromEntries(Object.entries(filters).filter(([, v]) => v !== "")) } },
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
