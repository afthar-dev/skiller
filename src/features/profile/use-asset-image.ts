"use client";

import { useQuery } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";

/** Which rendition to show: the API makes a 256 px and a 1024 px webp of every image. */
export type ImageSize = "256" | "1024";

/** The public URL of one of the member's own READY images. Null while loading, when there is no asset, and when the asset cannot be read. */
export function useAssetImage(assetId: string | null | undefined, size: ImageSize): string | null {
  const query = useQuery({
    queryKey: ["media", assetId ?? "none"],
    queryFn: async () => unwrap(await api.GET("/v1/media/{id}", { params: { path: { id: assetId! } } })),
    enabled: Boolean(assetId),
    staleTime: 10 * 60 * 1000,
    retry: false,
  });
  const urls = query.data?.urls;
  if (!assetId || !urls) return null;
  return urls[size] ?? Object.values(urls)[0] ?? null;
}
