"use client";

import { useInfiniteQuery, useMutation, useQueryClient, type InfiniteData, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import { adjustCommentCount } from "./engagement";
import type { Reel, ReelComment } from "./types";

export type CommentPage = { items: ReelComment[]; nextCursor: string | null };
type Cache = InfiniteData<CommentPage, string | undefined>;

export const commentKeys = {
  top: (reelId: string) => ["reels", "comments", reelId] as const,
  replies: (reelId: string, commentId: string) => ["reels", "replies", reelId, commentId] as const,
};

const PAGE = 20;

/** Top-level comments, newest first. */
export function useComments(reelId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: commentKeys.top(reelId),
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => unwrap(await api.GET("/v1/reels/{id}/comments", { params: { path: { id: reelId }, query: { limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } } })) as CommentPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
  });
}

/** One level of replies to a comment, oldest first. Loaded only once the thread is opened. */
export function useReplies(reelId: string, commentId: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: commentKeys.replies(reelId, commentId),
    enabled,
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      unwrap(await api.GET("/v1/reels/{id}/comments/{commentId}/replies", { params: { path: { id: reelId, commentId }, query: { limit: PAGE, ...(pageParam ? { cursor: pageParam } : {}) } } })) as CommentPage,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
  });
}

function change(queryClient: QueryClient, key: readonly unknown[], edit: (page: CommentPage, index: number) => CommentPage): void {
  queryClient.setQueryData<Cache>(key, (data) => (data ? { ...data, pages: data.pages.map(edit) } : data));
}

const keyFor = (reelId: string, comment: Pick<ReelComment, "parentId">) => (comment.parentId ? commentKeys.replies(reelId, comment.parentId) : commentKeys.top(reelId));

function bumpReplyCount(queryClient: QueryClient, reelId: string, parentId: string, delta: number): void {
  change(queryClient, commentKeys.top(reelId), (page) => ({ ...page, items: page.items.map((c) => (c.id === parentId ? { ...c, replyCount: Math.max(0, c.replyCount + delta) } : c)) }));
}

export function usePostComment(reel: Reel) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { body: string; parentId?: string }) =>
      unwrap(await api.POST("/v1/reels/{id}/comments", { params: { path: { id: reel.id } }, body: input.parentId ? { body: input.body, parentId: input.parentId } : { body: input.body } })) as ReelComment,
    onSuccess: (comment) => {
      adjustCommentCount(reel, 1);
      if (comment.parentId) {
        // A reply to a reply joins the thread of the top-level comment, which the API reports as the parent.
        bumpReplyCount(queryClient, reel.id, comment.parentId, 1);
        queryClient.setQueryData<Cache>(commentKeys.replies(reel.id, comment.parentId), (data) => {
          if (!data) return data;
          const last = data.pages.length - 1;
          return { ...data, pages: data.pages.map((p, i) => (i === last && !data.pages[last].nextCursor ? { ...p, items: [...p.items, comment] } : p)) };
        });
      } else {
        change(queryClient, commentKeys.top(reel.id), (page, i) => (i === 0 ? { ...page, items: [comment, ...page.items.filter((c) => c.id !== comment.id)] } : page));
      }
    },
  });
}

export function useEditComment(reelId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { comment: ReelComment; body: string }) =>
      unwrap(await api.PATCH("/v1/reels/{id}/comments/{commentId}", { params: { path: { id: reelId, commentId: input.comment.id } }, body: { body: input.body } })) as ReelComment,
    onSuccess: (updated, { comment }) => {
      change(queryClient, keyFor(reelId, comment), (page) => ({ ...page, items: page.items.map((c) => (c.id === updated.id ? { ...c, ...updated } : c)) }));
    },
  });
}

export function useDeleteComment(reel: Reel) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (comment: ReelComment) => {
      unwrap(await api.DELETE("/v1/reels/{id}/comments/{commentId}", { params: { path: { id: reel.id, commentId: comment.id } } }));
    },
    onSuccess: (_data, comment) => {
      adjustCommentCount(reel, -1);
      if (comment.parentId) {
        change(queryClient, commentKeys.replies(reel.id, comment.parentId), (page) => ({ ...page, items: page.items.filter((c) => c.id !== comment.id) }));
        bumpReplyCount(queryClient, reel.id, comment.parentId, -1);
        return;
      }
      // A comment that has replies stays as "[deleted]" so they keep their place; one without replies simply goes.
      change(queryClient, commentKeys.top(reel.id), (page) => ({
        ...page,
        items: comment.replyCount > 0 ? page.items.map((c) => (c.id === comment.id ? { ...c, status: "DELETED" as const, body: "" } : c)) : page.items.filter((c) => c.id !== comment.id),
      }));
    },
  });
}
