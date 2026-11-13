"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { paths } from "@/lib/api";

export type ReviewCourse = paths["/v1/admin/courses/review-queue"]["get"]["responses"]["200"]["content"]["application/json"]["items"][number];

async function loadQueue(cursor: string) {
  return unwrap(await api.GET("/v1/admin/courses/review-queue", { params: { query: cursor ? { cursor } : {} } }));
}

type QueuePage = { items: ReviewCourse[]; nextCursor?: string | null };

export const reviewKeys = { queue: ["admin", "courses", "queue"] as const, page: (cursor: string) => ["admin", "courses", "queue", cursor] as const };

export function useReviewQueue(cursor: string) {
  return useQuery({ queryKey: reviewKeys.page(cursor), queryFn: () => loadQueue(cursor) });
}

export type CourseAction = "approve" | "reject" | "flag" | "unflag";

/**
 * Approve, reject (reason), flag (reason) or unflag (reason) a course. A decision on a course in the queue takes it out of every cached
 * page on success; on failure the queue stays as it was.
 */
export function useCourseAction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, action, reason }: { id: string; action: CourseAction; reason?: string }) => {
      const params = { path: { id } };
      switch (action) {
        case "approve":
          return unwrap(await api.POST("/v1/admin/courses/{id}/approve", { params }));
        case "reject":
          return unwrap(await api.POST("/v1/admin/courses/{id}/reject", { params, body: { reason: reason as string } }));
        case "flag":
          return unwrap(await api.POST("/v1/admin/courses/{id}/flag", { params, body: { reason: reason as string } }));
        case "unflag":
          return unwrap(await api.POST("/v1/admin/courses/{id}/unflag", { params, body: { reason: reason as string } }));
      }
    },
    onSuccess: (_course, { id, action }) => {
      if (action === "approve" || action === "reject") {
        queryClient.setQueriesData<QueuePage>({ queryKey: reviewKeys.queue }, (page) => (page ? { ...page, items: page.items.filter((c) => c.id !== id) } : page));
        void queryClient.invalidateQueries({ queryKey: reviewKeys.queue });
      }
      // The learner-side curriculum and status the preview shows come from the learn endpoints.
      void queryClient.invalidateQueries({ queryKey: ["me", "learning", "course"] });
    },
  });
}

/** The course behind a slug as a moderator may see it (in review, published or flagged): its id, status and outline. */
export { useLearnCourse as useCoursePreview } from "@/features/learn";
