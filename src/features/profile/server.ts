import { cache } from "react";
import { publicFetch } from "@/lib/api";
import type { PublicProfile } from "./types";

/** Public profile for server components. Deduplicated per request; null when there is no such handle. */
export const getPublicProfile = cache((handle: string) => publicFetch<PublicProfile>(`/v1/profiles/${encodeURIComponent(handle)}`));
