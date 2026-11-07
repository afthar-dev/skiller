"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { api, friendlyMessage, unwrap } from "@/lib/api";
import { profileKeys, useProfile } from "./queries";
import type { PublicProfile } from "./types";

/** Follow or unfollow `handle`. Flips at once and rolls back, with a message, if the request fails. */
export function FollowButton({ handle }: { handle: string }) {
  const { status, me } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [message, setMessage] = useState<string | null>(null);

  const isSelf = me?.profile.handle.toLowerCase() === handle.toLowerCase();
  const signedIn = status === "signedIn";
  const profile = useProfile(handle, signedIn && !isSelf);
  const following = profile.data?.isFollowing ?? false;

  const toggle = useMutation({
    mutationFn: async (next: boolean) => {
      const options = { params: { path: { handle } } };
      unwrap(next ? await api.POST("/v1/profiles/{handle}/follow", options) : await api.DELETE("/v1/profiles/{handle}/follow", options));
    },
    onMutate: async (next) => {
      setMessage(null);
      const key = profileKeys.profile(handle);
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<PublicProfile>(key);
      if (previous) queryClient.setQueryData<PublicProfile>(key, { ...previous, isFollowing: next });
      return { previous };
    },
    onError: (error, _next, context) => {
      if (context?.previous) queryClient.setQueryData(profileKeys.profile(handle), context.previous);
      setMessage(friendlyMessage(error));
    },
  });

  if (isSelf) return null;

  function onClick() {
    if (status === "signedOut") {
      router.push(`/sign-in?next=${encodeURIComponent(`/u/${handle}`)}`);
      return;
    }
    toggle.mutate(!following);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        variant={following ? "outline" : "default"}
        aria-pressed={following}
        disabled={status === "loading" || (signedIn && profile.isPending) || toggle.isPending}
        onClick={onClick}
        className="h-11 min-w-28"
      >
        {following ? "Following" : "Follow"}
      </Button>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
    </div>
  );
}
