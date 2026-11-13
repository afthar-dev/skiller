"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";

export type Range = { from: string; to: string };

const query = (range: Range, extra: Record<string, string> = {}): never => {
  const out: Record<string, string> = { ...extra };
  if (range.from) out.from = range.from;
  if (range.to) out.to = range.to;
  return out as never;
};

export const analyticsKeys = { all: ["admin", "analytics"] as const };

export function useOverview(range: Range) {
  return useQuery({
    queryKey: [...analyticsKeys.all, "overview", range],
    queryFn: async () => unwrap(await api.GET("/v1/admin/analytics/overview", { params: { query: query(range) } })),
  });
}

export function useSeries(range: Range, key: string) {
  return useQuery({
    queryKey: [...analyticsKeys.all, "series", range, key],
    queryFn: async () => unwrap(await api.GET("/v1/admin/analytics/series", { params: { query: query(range, { keys: key }) } })),
  });
}

export function useFunnel(range: Range) {
  return useQuery({
    queryKey: [...analyticsKeys.all, "funnel", range],
    queryFn: async () => unwrap(await api.GET("/v1/admin/analytics/funnel", { params: { query: query(range) } })),
  });
}

export function useRebuild() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (range: Required<Range>) => unwrap(await api.POST("/v1/admin/analytics/rebuild", { body: range })),
    // The rebuild runs in the background, so the numbers change later; the next read shows them.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: analyticsKeys.all }),
  });
}

/** The file name the API gave in Content-Disposition, or a plain default when the header is not readable. */
export function filenameOf(response: Response): string {
  const header = response.headers.get("Content-Disposition") ?? "";
  // filename* (RFC 5987, percent-encoded) wins over a plain filename; a stray % in either never throws.
  const star = /filename\*\s*=\s*(?:[\w-]+'[^']*')?"?([^";]+)"?/i.exec(header);
  const plain = /(?:^|[;\s])filename\s*=\s*"?([^";]+)"?/i.exec(header);
  const safe = (raw: string) => {
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  };
  const name = (star ? safe(star[1]) : plain ? safe(plain[1]) : "").trim();
  return name || "skiller-analytics.csv";
}

/** Asks the API for the CSV and hands it to the browser as a download, byte for byte, under the API's file name. */
export async function downloadCsv(range: Range, key: string): Promise<string> {
  const result = await api.GET("/v1/admin/analytics/export", { params: { query: query(range, { keys: key }) }, parseAs: "blob" });
  if (result.response.status >= 400) {
    // A failed export is the API's usual JSON error; with a blob reader it arrives as text.
    let error: unknown = result.error;
    if (typeof error === "string") {
      try {
        error = JSON.parse(error);
      } catch {
        error = null;
      }
    }
    unwrap({ error, response: result.response });
  }
  const name = filenameOf(result.response);
  const url = URL.createObjectURL(result.data as Blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Some browsers cancel the download if the URL is revoked at once.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}
