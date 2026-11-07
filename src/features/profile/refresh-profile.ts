"use server";

import { updateTag } from "next/cache";
import { profileTag } from "./profile-tag";

/** Called after a member saves an edit: expires the server's cached copy of their public profile, so the next visit shows the edit. Expires nothing but cached public data. */
export async function refreshPublicProfile(handle: string): Promise<void> {
  if (typeof handle !== "string" || handle.length === 0 || handle.length > 64) return;
  updateTag(profileTag(handle));
}
