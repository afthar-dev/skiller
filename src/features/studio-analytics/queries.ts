"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth";
import { api, unwrap } from "@/lib/api";
import type { DayRange } from "./range";
import type { CourseAnalytics, CourseReview, ReviewsPage } from "./types";

export const analyticsKeys = {
  course: (id: string, range: DayRange | null) => ["studio", "course", id, "analytics", range?.from ?? "default", range?.to ?? "default"] as const,
  reviews: (slug: string) => ["studio", "reviews", slug] as const,
};

/** Numbers for one course over a range (the API's default range, the last 30 days, when none is chosen). */
export function useCourseAnalytics(id: string, range: DayRange | null) {
  const { status } = useSession();
  return useQuery({
    queryKey: analyticsKeys.course(id, range),
    enabled: status === "signedIn",
    queryFn: async () =>
      unwrap(await api.GET("/v1/studio/courses/{id}/analytics", { params: { path: { id }, query: range ? { from: range.from, to: range.to } : {} } })) as CourseAnalytics,
  });
}

/** The public reviews of a course, newest first. A course that is not public yet answers 404, which is "no reviews yet" to its author. */
export function useCourseReviews(slug: string | undefined) {
  return useInfiniteQuery({
    queryKey: analyticsKeys.reviews(slug ?? ""),
    enabled: Boolean(slug),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      unwrap(await api.GET("/v1/courses/{slug}/reviews", { params: { path: { slug: slug as string }, query: pageParam ? { cursor: pageParam } : {} } })) as ReviewsPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
}

/** Saves the author's reply (one per review, editable) and puts the returned review in place in the cached pages. */
export function useReplyToReview(slug: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, body }: { id: string; body: string }) => unwrap(await api.PUT("/v1/studio/reviews/{id}/reply", { params: { path: { id } }, body: { body } })) as CourseReview,
    onSuccess: (updated) => {
      queryClient.setQueryData<{ pages: ReviewsPage[]; pageParams: unknown[] }>(analyticsKeys.reviews(slug), (old) =>
        old ? { ...old, pages: old.pages.map((page) => ({ ...page, items: page.items.map((r) => (r.id === updated.id ? { ...r, ...updated } : r)) })) } : old,
      );
    },
  });
}
