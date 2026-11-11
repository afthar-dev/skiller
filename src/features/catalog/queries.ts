import { cache } from "react";
import { publicFetch } from "@/lib/api/server";
import { toCatalogSearch, type CatalogQuery } from "./filters";
import type { CourseCategory, CourseDetail, CoursePageOfSummaries, Curriculum, ReviewsPage } from "./types";

/** Server-side reads for the public catalog. Server components only (publicFetch is server-only). */

export { PAGE_SIZE } from "./page-size";
import { PAGE_SIZE } from "./page-size";
import { courseTag } from "./course-tag";
export { courseTag };

const slugPath = (slug: string) => encodeURIComponent(slug);

/** Course detail: cached 60 s, tagged, null when hidden, flagged, unpublished or unknown. */
export const getCourse = cache((slug: string) => publicFetch<CourseDetail>(`/v1/courses/${slugPath(slug)}`, { tags: [courseTag(slug)] }));

export const getCurriculum = cache((slug: string) =>
  publicFetch<Curriculum>(`/v1/courses/${slugPath(slug)}/curriculum`, { tags: [courseTag(slug)] }),
);

/** First page of reviews with the rating summary. */
export const getReviews = cache((slug: string) =>
  publicFetch<ReviewsPage>(`/v1/courses/${slugPath(slug)}/reviews?limit=${PAGE_SIZE}`, { tags: [courseTag(slug)] }),
);

export const getCategories = cache(async (): Promise<CourseCategory[]> => {
  const body = await publicFetch<{ items: CourseCategory[] }>("/v1/categories", { tags: ["categories"] });
  return body?.items ?? [];
});

/** One page of search results. Dynamic (every query differs) and made for the visitor, so the API counts their address. */
export function searchCourses(query: CatalogQuery, clientIp: string | undefined): Promise<CoursePageOfSummaries | null> {
  const params = toCatalogSearch(query);
  params.set("limit", String(PAGE_SIZE));
  return publicFetch<CoursePageOfSummaries>(`/v1/courses?${params.toString()}`, { revalidate: 0, clientIp });
}
