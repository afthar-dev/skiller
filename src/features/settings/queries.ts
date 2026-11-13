"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";
import { showCreator } from "@/features/reels";
import { api, unwrap } from "@/lib/api";
import type { paths } from "@/lib/api";

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type SessionsResponse = Json<paths["/v1/auth/sessions"]["get"]["responses"][200]>;
export type DeviceSession = SessionsResponse["items"][number];
export type PreferencesResponse = Json<paths["/v1/me/notification-preferences"]["get"]["responses"][200]>;
export type Preference = PreferencesResponse["items"][number];
export type PreferenceType = Preference["type"];
export type RelationPage = Json<paths["/v1/me/blocks"]["get"]["responses"][200]>;
export type RelationRow = RelationPage["items"][number];

export const settingsKeys = {
  sessions: ["settings", "sessions"] as const,
  preferences: ["settings", "notification-preferences"] as const,
  relation: (kind: RelationKind) => ["settings", kind] as const,
};

// Sessions

export function useSessions() {
  return useQuery({
    queryKey: settingsKeys.sessions,
    queryFn: async () => unwrap(await api.GET("/v1/auth/sessions")) as SessionsResponse,
  });
}

export function useRevokeSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      unwrap(await api.DELETE("/v1/auth/sessions/{id}", { params: { path: { id } } }));
    },
    onSuccess: (_data, id) => {
      // Revoking the session in use ends it for the server too: reading the list again would only fail with a 401 and
      // race the sign-out that follows. The caller signs out instead.
      const current = queryClient.getQueryData<SessionsResponse>(settingsKeys.sessions)?.items.find((s) => s.id === id)?.current;
      if (current) return;
      return queryClient.invalidateQueries({ queryKey: settingsKeys.sessions });
    },
  });
}

export function useRevokeOthers() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      unwrap(await api.POST("/v1/auth/sessions/revoke-others"));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: settingsKeys.sessions }),
  });
}

// Notification preferences

export function usePreferences() {
  return useQuery({
    queryKey: settingsKeys.preferences,
    queryFn: async () => unwrap(await api.GET("/v1/me/notification-preferences")) as PreferencesResponse,
  });
}

type PreferenceChange = { type: PreferenceType; inApp?: boolean; email?: boolean };

/** Saves one change with `PUT`. The switch flips at once; a failure puts the previous state back. */
export function useSetPreference() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (change: PreferenceChange) =>
      unwrap(await api.PUT("/v1/me/notification-preferences", { body: { items: [change] } })) as PreferencesResponse,
    onMutate: async (change) => {
      await queryClient.cancelQueries({ queryKey: settingsKeys.preferences });
      const previous = queryClient.getQueryData<PreferencesResponse>(settingsKeys.preferences);
      if (previous) {
        queryClient.setQueryData<PreferencesResponse>(settingsKeys.preferences, {
          items: previous.items.map((p) => (p.type === change.type ? { ...p, ...change } : p)),
        });
      }
      return { previous };
    },
    onError: (_error, _change, context) => {
      if (context?.previous) queryClient.setQueryData(settingsKeys.preferences, context.previous);
    },
    onSuccess: (data) => queryClient.setQueryData(settingsKeys.preferences, data),
  });
}

// Blocked and muted members

export type RelationKind = "blocks" | "mutes";

export function useRelationList(kind: RelationKind) {
  return useInfiniteQuery({
    queryKey: settingsKeys.relation(kind),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const params = { query: pageParam ? { cursor: pageParam } : {} };
      return (
        kind === "blocks" ? unwrap(await api.GET("/v1/me/blocks", { params })) : unwrap(await api.GET("/v1/me/mutes", { params }))
      ) as RelationPage;
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Unblock or unmute. The row leaves the list at once and comes back if the request fails. */
export function useRemoveRelation(kind: RelationKind) {
  const queryClient = useQueryClient();
  const key = settingsKeys.relation(kind);
  return useMutation({
    mutationFn: async (handle: string) => {
      const options = { params: { path: { handle } } };
      if (kind === "blocks") unwrap(await api.DELETE("/v1/blocks/{handle}", options));
      else unwrap(await api.DELETE("/v1/mutes/{handle}", options));
    },
    onMutate: async (handle) => {
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<InfiniteData<RelationPage, string | undefined>>(key);
      if (previous) {
        queryClient.setQueryData<InfiniteData<RelationPage, string | undefined>>(key, {
          ...previous,
          pages: previous.pages.map((p) => ({ ...p, items: p.items.filter((r) => r.handle !== handle) })),
        });
      }
      return { previous };
    },
    onSuccess: (_data, handle, context) => {
      if (kind !== "blocks") return;
      const row = context?.previous?.pages.flatMap((page) => page.items).find((r) => r.handle === handle);
      showCreator({ id: row?.id, handle }); // their conversations and reels may show again in this visit
    },
    onError: (_error, _handle, context) => {
      if (context?.previous) queryClient.setQueryData(key, context.previous);
    },
  });
}

// Creator

export function useBecomeCreator() {
  return useMutation({
    mutationFn: async () => unwrap(await api.POST("/v1/me/become-creator", { body: { acceptTerms: true } })),
  });
}
