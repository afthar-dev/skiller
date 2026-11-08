import type { paths } from "@/lib/api";

type JsonBody<Operation> = Operation extends { responses: { 200: { content: { "application/json": infer Body } } } } ? Body : never;

export type CoursePageOfSummaries = JsonBody<paths["/v1/courses"]["get"]>;
export type CourseSummary = CoursePageOfSummaries["items"][number];
export type CourseDetail = JsonBody<paths["/v1/courses/{slug}"]["get"]>;
export type Curriculum = JsonBody<paths["/v1/courses/{slug}/curriculum"]["get"]>;
export type CurriculumSection = Curriculum["sections"][number];
export type CurriculumLesson = CurriculumSection["lessons"][number];
export type CourseCategory = JsonBody<paths["/v1/categories"]["get"]>["items"][number];
export type ReviewsPage = JsonBody<paths["/v1/courses/{slug}/reviews"]["get"]>;
export type Review = ReviewsPage["items"][number];

export const LEVEL_LABELS: Record<CourseSummary["level"], string> = {
  BEGINNER: "Beginner",
  INTERMEDIATE: "Intermediate",
  ADVANCED: "Advanced",
  ALL: "All levels",
};

/** "45 min", "1 h 05 min". Whole minutes, never below one. */
export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60));
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")} min`;
}
