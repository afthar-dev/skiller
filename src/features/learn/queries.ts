"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { ProgressResult } from "./types";

/**
 * Everything the learner sees about their own learning sits under ["me", "learning"], the prefix checkout and enrolment invalidate
 * when a course is bought, so a new course shows up in My learning and its lessons open at once.
 */
export const learnKeys = {
  all: ["me", "learning"] as const,
  list: ["me", "learning", "list"] as const,
  course: (slug: string) => ["me", "learning", "course", slug] as const,
  lesson: (id: string) => ["me", "learning", "lesson", id] as const,
};

/** My courses with progress, most recently enrolled first, a page at a time. */
export function useLearning() {
  return useInfiniteQuery({
    queryKey: learnKeys.list,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/me/learning", { params: { query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** The curriculum of a course I may learn, with my progress per lesson. 403 COURSE_NOT_ENROLLED / 404 when I may not. */
export function useLearnCourse(slug: string, options: { enabled?: boolean } = {}) {
  return useQuery({
    queryKey: learnKeys.course(slug),
    enabled: options.enabled ?? true,
    queryFn: async () => unwrap(await api.GET("/v1/learn/courses/{slug}", { params: { path: { slug } } })),
  });
}

/** One lesson's content. A resource link inside is good for 5 minutes, so it is never served stale for long. */
export function useLesson(id: string) {
  return useQuery({
    queryKey: learnKeys.lesson(id),
    queryFn: async () => unwrap(await api.GET("/v1/learn/lessons/{id}", { params: { path: { id } } })),
    staleTime: 60_000,
  });
}

/** Progress changed (a heartbeat completed a video, or an article was marked complete): the lists that show it are read again. */
export function useRefreshProgress(slug: string | undefined) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: learnKeys.list });
    if (slug) void queryClient.invalidateQueries({ queryKey: learnKeys.course(slug) });
  };
}

/** Marks an article or resource lesson complete. The API decides; videos finish by watching and quizzes by passing. */
export function useCompleteLesson(lessonId: string, slug: string | undefined) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<ProgressResult> => unwrap(await api.POST("/v1/learn/lessons/{id}/complete", { params: { path: { id: lessonId } } })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: learnKeys.lesson(lessonId) });
      void queryClient.invalidateQueries({ queryKey: learnKeys.list });
      if (slug) void queryClient.invalidateQueries({ queryKey: learnKeys.course(slug) });
    },
  });
}
