import { cache } from "react";
import { publicFetch } from "@/lib/api";
import { profileTag } from "./profile-tag";
import type { PublicProfile } from "./types";

/**
 * Public profile for server components. Deduplicated per request and cached for the public-fetch window, tagged so the owner's own
 * edits expire it at once (refreshPublicProfile). Null when there is no such handle.
 */
export const getPublicProfile = cache((handle: string) => publicFetch<PublicProfile>(`/v1/profiles/${encodeURIComponent(handle)}`, { next: { tags: [profileTag(handle)] } }));
