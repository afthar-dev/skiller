import type { paths } from "@/lib/api";

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type CourseAnalytics = Json<paths["/v1/studio/courses/{id}/analytics"]["get"]["responses"][200]>;
export type ReviewsPage = Json<paths["/v1/courses/{slug}/reviews"]["get"]["responses"][200]>;
export type CourseReview = ReviewsPage["items"][number];
