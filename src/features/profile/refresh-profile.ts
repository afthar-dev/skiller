"use server";

import { updateTag } from "next/cache";
import { askAsCaller } from "@/lib/api/caller";
import { profileTag } from "./profile-tag";

/**
 * Called after a member saves an edit: expires the server's cached copy of their public profile, so the next visit shows the edit. A server
 * action is open to anyone who can post to it, so it acts only for a signed-in member and only for their own handle (checked with the
 * access token sent along); anyone else changes nothing. Expires nothing but cached public data.
 */
export async function refreshPublicProfile(handle: string, accessToken: string | null): Promise<void> {
  if (typeof handle !== "string" || handle.length === 0 || handle.length > 64) return;
  const me = await askAsCaller<{ profile?: { handle?: string } }>("/v1/me", accessToken);
  if (!me || me.profile?.handle !== handle) return;
  updateTag(profileTag(handle));
}
