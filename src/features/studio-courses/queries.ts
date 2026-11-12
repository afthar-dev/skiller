"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth";
import { api, ApiError, unwrap } from "@/lib/api";
import type { Category, CoursePatch, CreateCourseBody, Curriculum, LessonPatch, MySubscription, NewLesson, OrderBody, QuizBody, StudioCourse, StudioQuiz } from "./types";

export const studioKeys = {
  courses: ["studio", "courses"] as const,
  course: (id: string) => ["studio", "course", id] as const,
  curriculum: (id: string) => ["studio", "course", id, "curriculum"] as const,
  quiz: (courseId: string, lessonId: string) => ["studio", "course", courseId, "quiz", lessonId] as const,
  categories: ["categories"] as const,
  plan: ["subscription", "me"] as const,
};

const params = (id: string) => ({ params: { path: { id } } });

export function useStudioCourses() {
  return useInfiniteQuery({
    queryKey: studioKeys.courses,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/studio/courses", { params: { query: pageParam ? { cursor: pageParam } : {} } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useStudioCourse(id: string) {
  return useQuery({ queryKey: studioKeys.course(id), queryFn: async () => unwrap(await api.GET("/v1/studio/courses/{id}", params(id))) as StudioCourse });
}

export function useCategories() {
  return useQuery({ queryKey: studioKeys.categories, queryFn: async () => unwrap(await api.GET("/v1/categories")).items as Category[], staleTime: 60 * 60 * 1000 });
}

/** The member's plan with limits and usage (`GET /v1/subscriptions/me`). */
export function usePlan() {
  const { status } = useSession();
  return useQuery({ queryKey: studioKeys.plan, queryFn: async () => unwrap(await api.GET("/v1/subscriptions/me")) as MySubscription, enabled: status === "signedIn" });
}

/** Every course action returns the course; the cached copy and the list follow it. */
function remember(queryClient: QueryClient, course: StudioCourse) {
  queryClient.setQueryData(studioKeys.course(course.id), course);
  void queryClient.invalidateQueries({ queryKey: studioKeys.courses });
}

export function useCreateCourse() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CreateCourseBody) => unwrap(await api.POST("/v1/studio/courses", { body })) as StudioCourse,
    onSuccess: (course) => remember(queryClient, course),
  });
}

export function useUpdateCourse(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CoursePatch) => unwrap(await api.PATCH("/v1/studio/courses/{id}", { ...params(id), body })) as StudioCourse,
    onSuccess: (course) => remember(queryClient, course),
  });
}

export type CourseAction = "submit" | "withdraw" | "archive";

export function useCourseAction(id: string, action: CourseAction) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const path = `/v1/studio/courses/{id}/${action}` as const;
      return unwrap(await api.POST(path, params(id))) as StudioCourse;
    },
    onSuccess: (course) => {
      remember(queryClient, course);
      void queryClient.invalidateQueries({ queryKey: studioKeys.plan });
    },
  });
}

export function useCurriculum(id: string) {
  return useQuery({ queryKey: studioKeys.curriculum(id), queryFn: async () => unwrap(await api.GET("/v1/studio/courses/{id}/curriculum", params(id))) as Curriculum });
}

function curriculumChanged(queryClient: QueryClient, id: string) {
  return queryClient.invalidateQueries({ queryKey: studioKeys.curriculum(id) });
}

export function useAddSection(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (title: string) => unwrap(await api.POST("/v1/studio/courses/{id}/sections", { ...params(id), body: { title } })),
    onSuccess: () => curriculumChanged(queryClient, id),
  });
}

export function useRenameSection(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ sectionId, title }: { sectionId: string; title: string }) =>
      unwrap(await api.PATCH("/v1/studio/courses/{id}/sections/{sectionId}", { params: { path: { id, sectionId } }, body: { title } })),
    onSuccess: () => curriculumChanged(queryClient, id),
  });
}

export function useDeleteSection(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (sectionId: string) => unwrap(await api.DELETE("/v1/studio/courses/{id}/sections/{sectionId}", { params: { path: { id, sectionId } } })),
    onSuccess: () => curriculumChanged(queryClient, id),
  });
}

export function useAddLesson(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: NewLesson) => unwrap(await api.POST("/v1/studio/courses/{id}/lessons", { ...params(id), body })),
    onSuccess: () => curriculumChanged(queryClient, id),
  });
}

export function useUpdateLesson(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ lessonId, patch }: { lessonId: string; patch: LessonPatch }) =>
      unwrap(await api.PATCH("/v1/studio/courses/{id}/lessons/{lessonId}", { params: { path: { id, lessonId } }, body: patch })),
    onSuccess: () => curriculumChanged(queryClient, id),
  });
}

export function useDeleteLesson(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (lessonId: string) => unwrap(await api.DELETE("/v1/studio/courses/{id}/lessons/{lessonId}", { params: { path: { id, lessonId } } })),
    onSuccess: () => curriculumChanged(queryClient, id),
  });
}

export function useSaveOrder(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: OrderBody) => unwrap(await api.PUT("/v1/studio/courses/{id}/order", { ...params(id), body })) as Curriculum,
    onSuccess: (curriculum) => queryClient.setQueryData(studioKeys.curriculum(id), curriculum),
  });
}

/** The quiz of a QUIZ lesson. A lesson that has none yet answers 404 QUIZ_NOT_FOUND, which is an empty quiz, not an error. */
export function useQuiz(courseId: string, lessonId: string) {
  return useQuery({
    queryKey: studioKeys.quiz(courseId, lessonId),
    queryFn: async (): Promise<StudioQuiz | null> => {
      try {
        return unwrap(await api.GET("/v1/studio/courses/{id}/lessons/{lessonId}/quiz", { params: { path: { id: courseId, lessonId } } }));
      } catch (e) {
        if (e instanceof ApiError && e.code === "QUIZ_NOT_FOUND") return null;
        throw e;
      }
    },
  });
}

export function useSaveQuiz(courseId: string, lessonId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: QuizBody) =>
      unwrap(await api.PUT("/v1/studio/courses/{id}/lessons/{lessonId}/quiz", { params: { path: { id: courseId, lessonId } }, body })) as StudioQuiz,
    onSuccess: (quiz) => {
      queryClient.setQueryData(studioKeys.quiz(courseId, lessonId), quiz);
      return curriculumChanged(queryClient, courseId);
    },
  });
}
