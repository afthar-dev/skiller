"use client";

import Link from "next/link";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { friendlyMessage } from "@/lib/api";

/**
 * "Message seller". Signed-out visitors are sent to sign in and come back to this gig; a member opens the compose screen for this gig
 * (`/messages/new?gig=<id>&slug=<slug>`, which starts the conversation with the first message); the seller sees a link to their own gig in Studio instead.
 */
export function MessageSeller({ gig }: { gig: { id: string; slug: string; sellerHandle: string | null } }) {
  const { status, me, error, retry } = useSession();
  const row = "flex flex-col gap-2";
  const button = "h-11 w-full text-base";

  if (status === "loading" && error) {
    return (
      <div className={row}>
        <Button variant="outline" className={button} onClick={() => void retry()}>
          Try again
        </Button>
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(error)}
        </p>
      </div>
    );
  }
  if (status === "loading") {
    return (
      <Button disabled aria-busy="true" className={button}>
        Message seller
      </Button>
    );
  }
  if (status === "signedOut") {
    return (
      <div className={row}>
        <Button asChild className={button}>
          <Link href={`/sign-in?next=${encodeURIComponent(`/gigs/${gig.slug}`)}`}>
            <MessageCircle aria-hidden /> Sign in to message the seller
          </Link>
        </Button>
      </div>
    );
  }
  if (gig.sellerHandle && me?.profile.handle.toLowerCase() === gig.sellerHandle.toLowerCase()) {
    return (
      <div className={row}>
        <p className="text-sm text-muted-foreground">This is your gig.</p>
        <Button asChild variant="outline" className={button}>
          <Link href={`/studio/gigs/${gig.id}`}>Edit in Studio</Link>
        </Button>
      </div>
    );
  }
  return (
    <Button asChild className={button}>
      <Link href={`/messages/new?gig=${encodeURIComponent(gig.id)}&slug=${encodeURIComponent(gig.slug)}`}>
        <MessageCircle aria-hidden /> Message seller
      </Link>
    </Button>
  );
}
