"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { profileKeys } from "./queries";
import type { PublicProfile } from "./types";

const link =
  "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60";

/**
 * Follower and following counts. They start as the server-rendered numbers and follow the profile query,
 * so following or unfollowing updates them at once instead of after a reload.
 */
export function ProfileCounts({ handle, followersCount, followingCount }: { handle: string; followersCount: number; followingCount: number }) {
  // Never fetches by itself: it only reads what the follow button (or the editor) keeps in the cache.
  const { data } = useQuery<PublicProfile>({
    queryKey: profileKeys.profile(handle),
    enabled: false,
  });
  const followers = data?.followersCount ?? followersCount;
  const following = data?.followingCount ?? followingCount;
  return (
    <p className="mt-3 flex gap-5 text-sm">
      <Link href={`/u/${handle}/followers`} className={link}>
        <strong>{followers}</strong> {followers === 1 ? "follower" : "followers"}
      </Link>
      <Link href={`/u/${handle}/following`} className={link}>
        <strong>{following}</strong> following
      </Link>
    </p>
  );
}
