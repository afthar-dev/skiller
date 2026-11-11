"use server";

import { updateTag } from "next/cache";
import { courseTag } from "@/features/catalog";

/** Called after a learner posts or changes a review: expires the server's cached copy of the course page data, so the next visit shows the new rating and review. Expires nothing but cached public data. */
export async function refreshCoursePage(slug: string): Promise<void> {
  if (typeof slug !== "string" || slug.length === 0 || slug.length > 200) return;
  updateTag(courseTag(slug));
}
