"use client";

import Link from "next/link";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { friendlyMessage } from "@/lib/api";
import { useBecomeCreator } from "./queries";

/** Terms checkbox and button. On success `me` is reloaded, which adds Studio to the navigation. */
export function BecomeCreator() {
  const { me, reload } = useSession();
  const become = useBecomeCreator();
  const termsId = useId();
  const [accepted, setAccepted] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  if (me?.profile.isCreator && !done) {
    return (
      <div className="flex flex-col gap-2">
        <p>You are already a creator. Your Studio is in the menu.</p>
        <Link href="/soon?feature=studio" className="w-fit rounded-sm text-primary underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60">
          Open Studio
        </Link>
      </div>
    );
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!accepted) return;
    setMessage(null);
    try {
      await become.mutateAsync();
      await reload();
      setDone(true);
    } catch (e) {
      setMessage(friendlyMessage(e));
    }
  }

  if (done) {
    return (
      <p role="status" className="font-medium">
        You are now a creator. Studio is in your menu.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <p className="text-sm text-muted-foreground">
        Creators publish courses, reels and gigs from Studio and get paid out to their bank or UPI.
      </p>
      <div className="flex items-start gap-3">
        <input
          id={termsId}
          type="checkbox"
          checked={accepted}
          onChange={(e) => setAccepted(e.target.checked)}
          className="mt-1 size-5 shrink-0 rounded border-input accent-primary outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
        />
        <label htmlFor={termsId} className="text-sm">
          I accept the creator terms
        </label>
      </div>
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      <Button type="submit" size="lg" className="h-12" disabled={!accepted || become.isPending}>
        {become.isPending ? "Working" : "Become a creator"}
      </Button>
    </form>
  );
}
