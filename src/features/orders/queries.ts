"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { api, unwrap, type components } from "@/lib/api";

export type Order = components["schemas"]["Order"];

export const orderKeys = { all: ["orders"] as const };

/** My orders, newest first, a page at a time. */
export function useOrders() {
  return useInfiniteQuery({
    queryKey: orderKeys.all,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/orders", { params: { query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export type DocumentKind = "invoice" | "credit-note";

/** The 5-minute signed URL for a PDF. It is fetched when the person asks and used at once, never kept. */
export async function fetchDocumentUrl(kind: DocumentKind, id: string): Promise<string> {
  const result =
    kind === "invoice"
      ? await api.GET("/v1/invoices/{id}/download", { params: { path: { id } } })
      : await api.GET("/v1/credit-notes/{id}/download", { params: { path: { id } } });
  return unwrap(result).url;
}
