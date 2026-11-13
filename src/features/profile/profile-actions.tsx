"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { FollowButton } from "./follow-button";

/** Under the name on a profile: Edit profile on your own page, Follow and Message on anyone else's (Message for signed-in members). */
export function ProfileActions({ handle }: { handle: string }) {
  const { me, status } = useSession();
  if (me?.profile.handle.toLowerCase() === handle.toLowerCase()) {
    return (
      <Button asChild variant="outline" className="h-11">
        <Link href="/settings/profile">Edit profile</Link>
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {status === "signedIn" && (
        <Button asChild variant="outline" className="h-11">
          <Link href={`/messages/new?to=${encodeURIComponent(handle)}`}>
            <MessageCircle aria-hidden /> Message
          </Link>
        </Button>
      )}
      <FollowButton handle={handle} />
    </div>
  );
}
