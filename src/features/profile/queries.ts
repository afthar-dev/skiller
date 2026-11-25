"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/auth";
import type { Me } from "@/features/auth";
import { api, getAccessToken, unwrap } from "@/lib/api";
import { refreshPublicProfile } from "./refresh-profile";
import type { OwnProfile, ProfilePatch, ProfileSection, PublicProfile, SectionBody } from "./types";

export const profileKeys = {
  me: ["me"] as const,
  profile: (handle: string) => ["profile", handle.toLowerCase()] as const,
  people: (handle: string, kind: "followers" | "following") => ["profile", handle.toLowerCase(), kind] as const,
};

/** The signed-in member (`GET /v1/me`). Kept in step with the session after edits. */
export function useMe() {
  const { status } = useSession();
  return useQuery({
    queryKey: profileKeys.me,
    queryFn: async () => unwrap(await api.GET("/v1/me")) as Me,
    enabled: status === "signedIn",
  });
}

/** A profile with its lists, read with the member's token so `isFollowing` is present. */
export function useProfile(handle: string | undefined, enabled = true) {
  return useQuery({
    queryKey: profileKeys.profile(handle ?? ""),
    queryFn: async () => unwrap(await api.GET("/v1/profiles/{handle}", { params: { path: { handle: handle! } } })) as PublicProfile,
    enabled: enabled && Boolean(handle),
  });
}


/** The server caches public profiles for a minute; an edit expires the copy so the owner's next look at their page shows it. Best effort: the save already worked. */
async function expirePublicCopy(handle: string): Promise<void> {
  try {
    await refreshPublicProfile(handle, getAccessToken());
  } catch {
    // The page catches up when the cache window ends.
  }
}

export function useUpdateProfile() {
  const queryClient = useQueryClient();
  const { reload } = useSession();
  return useMutation({
    mutationFn: async (body: ProfilePatch) => unwrap(await api.PATCH("/v1/me/profile", { body })) as OwnProfile,
    onSuccess: async (profile) => {
      await expirePublicCopy(profile.handle);
      await queryClient.invalidateQueries({ queryKey: ["profile", profile.handle.toLowerCase()] });
      await queryClient.invalidateQueries({ queryKey: profileKeys.me });
      await reload();
    },
  });
}

/** Saves one list. Each call replaces the whole list through the matching `PUT /v1/me/<section>`. */
export function useReplaceSection<S extends ProfileSection>(section: S) {
  const queryClient = useQueryClient();
  const { me } = useSession();
  return useMutation({
    mutationFn: async (body: SectionBody[S]) => {
      switch (section) {
        case "experience":
          return unwrap(await api.PUT("/v1/me/experience", { body: body as SectionBody["experience"] })) as unknown;
        case "education":
          return unwrap(await api.PUT("/v1/me/education", { body: body as SectionBody["education"] })) as unknown;
        case "skills":
          return unwrap(await api.PUT("/v1/me/skills", { body: body as SectionBody["skills"] })) as unknown;
        default:
          return unwrap(await api.PUT("/v1/me/portfolio", { body: body as SectionBody["portfolio"] })) as unknown;
      }
    },
    onSuccess: async () => {
      if (me) {
        await expirePublicCopy(me.profile.handle);
        await queryClient.invalidateQueries({ queryKey: profileKeys.profile(me.profile.handle) });
      }
    },
  });
}

/** Followers or following, newest page last. Public data, so it works signed out too. */
export function useProfilePeople(handle: string, kind: "followers" | "following") {
  return useInfiniteQuery({
    queryKey: profileKeys.people(handle, kind),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) => {
      const params = { path: { handle }, query: pageParam ? { cursor: pageParam } : {} };
      return kind === "followers"
        ? unwrap(await api.GET("/v1/profiles/{handle}/followers", { params }))
        : unwrap(await api.GET("/v1/profiles/{handle}/following", { params }));
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
