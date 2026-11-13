"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type QueueItem = components["schemas"]["ModerationQueueItem"];
export type TargetType = QueueItem["targetType"];

type QueuePage = { items: QueueItem[]; nextCursor?: string | null };

export const moderationKeys = {
  queue: ["admin", "moderation", "queue"] as const,
  page: (cursor: string) => ["admin", "moderation", "queue", cursor] as const,
};

export function useModerationQueue(cursor: string) {
  return useQuery({
    queryKey: moderationKeys.page(cursor),
    queryFn: async () => unwrap(await api.GET("/v1/admin/moderation/reports", { params: { query: cursor ? { cursor } : {} } })),
  });
}

export type Decision = "uphold" | "dismiss";

/** Uphold or dismiss the reports on one item. On success the item leaves every cached page of the queue; on failure the queue is untouched. */
export function useDecide() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ item, decision, note }: { item: QueueItem; decision: Decision; note: string }) => {
      const path = { type: item.targetType, id: item.targetId };
      return decision === "uphold"
        ? unwrap(await api.POST("/v1/admin/moderation/targets/{type}/{id}/uphold", { params: { path }, body: { note } }))
        : unwrap(await api.POST("/v1/admin/moderation/targets/{type}/{id}/dismiss", { params: { path }, body: { note } }));
    },
    onSuccess: (_result, { item }) => {
      queryClient.setQueriesData<QueuePage>({ queryKey: moderationKeys.queue }, (page) =>
        page ? { ...page, items: page.items.filter((i) => !(i.targetType === item.targetType && i.targetId === item.targetId)) } : page,
      );
      void queryClient.invalidateQueries({ queryKey: moderationKeys.queue });
    },
  });
}

/** The content kind a queue row can be hidden with: a review, or the question or answer a COURSE_QA row says it is. Null when the API did not say. */
export function hideKindOf(item: QueueItem): ContentKind | null {
  if (item.targetType === "COURSE_REVIEW") return item.preview ? "review" : null;
  if (item.targetType === "COURSE_QA") return item.targetKind === "QUESTION" ? "question" : item.targetKind === "ANSWER" ? "answer" : null;
  return null;
}

export type ContentKind = "review" | "question" | "answer";
export const CONTENT_KINDS: { kind: ContentKind; label: string }[] = [
  { kind: "review", label: "Review" },
  { kind: "question", label: "Question" },
  { kind: "answer", label: "Answer" },
];

/** Hide or show again a learner's review, question or answer. The reason is required either way. */
export function useSetHidden() {
  const queryClient = useQueryClient();
  return useMutation({
    // The reports stay open after a hide, but the row's preview status (visible or hidden) has changed.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: moderationKeys.queue }),
    mutationFn: async ({ kind, id, hidden, reason }: { kind: ContentKind; id: string; hidden: boolean; reason: string }) => {
      const params = { path: { id } };
      const body = { reason };
      if (kind === "review") return unwrap(hidden ? await api.POST("/v1/admin/reviews/{id}/hide", { params, body }) : await api.POST("/v1/admin/reviews/{id}/unhide", { params, body }));
      if (kind === "question") return unwrap(hidden ? await api.POST("/v1/admin/questions/{id}/hide", { params, body }) : await api.POST("/v1/admin/questions/{id}/unhide", { params, body }));
      return unwrap(hidden ? await api.POST("/v1/admin/answers/{id}/hide", { params, body }) : await api.POST("/v1/admin/answers/{id}/unhide", { params, body }));
    },
  });
}
