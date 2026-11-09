"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { api, unwrap, type paths } from "@/lib/api";

type JsonBody<Operation> = Operation extends { responses: { 200: { content: { "application/json": infer Body } } } } ? Body : never;

export type Certificate = JsonBody<paths["/v1/me/certificates"]["get"]>["items"][number];

export const certificateKeys = { all: ["me", "certificates"] as const };

/** My certificates, newest first, a page at a time. Revoked ones are listed with their status. */
export function useCertificates() {
  return useInfiniteQuery({
    queryKey: certificateKeys.all,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/me/certificates", { params: { query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** The 5-minute signed link to the PDF. It is fetched when the person asks and used at once, never kept. */
export async function fetchCertificateUrl(code: string): Promise<string> {
  return unwrap(await api.GET("/v1/certificates/{code}/download", { params: { path: { code } } })).url;
}
