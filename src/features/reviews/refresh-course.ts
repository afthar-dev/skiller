"use server";

import { updateTag } from "next/cache";
import { courseTag } from "@/features/catalog";
import { askAsCaller } from "@/lib/api/caller";

/**
 * Called after a learner posts or changes a review: expires the server's cached copy of the course page data, so the next visit shows the
 * new rating and review. A server action is open to anyone who can post to it, so it acts only for a signed-in member who has a review on
 * that course (the API says so for the access token sent along); anyone else changes nothing. Expires nothing but cached public data.
 */
export async function refreshCoursePage(slug: string, accessToken: string | null): Promise<void> {
  if (typeof slug !== "string" || slug.length === 0 || slug.length > 200) return;
  if (!(await askAsCaller(`/v1/courses/${encodeURIComponent(slug)}/reviews/mine`, accessToken))) return;
  updateTag(courseTag(slug));
}
