"use client";

import Link from "next/link";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { FollowButton } from "./follow-button";

/** Under the name on a profile: Edit profile on your own page, Follow on anyone else's. */
export function ProfileActions({ handle }: { handle: string }) {
  const { me } = useSession();
  if (me?.profile.handle.toLowerCase() === handle.toLowerCase()) {
    return (
      <Button asChild variant="outline" className="h-11">
        <Link href="/settings/profile">Edit profile</Link>
      </Button>
    );
  }
  return <FollowButton handle={handle} />;
}
