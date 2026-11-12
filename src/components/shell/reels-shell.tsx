"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { BottomNav } from "./bottom-nav";
import { MemberSidebar } from "./member-sidebar";

/**
 * Frame for the reel feed, open to visitors who are not signed in. The feed takes all the height the phone's bottom bar leaves (or the
 * whole window beside the desktop sidebar). A visitor gets a Sign in button instead of the account menu.
 */
export function ReelsShell({ children }: { children: ReactNode }) {
  const { status } = useSession();
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:pl-64">
      <MemberSidebar />
      {status === "signedOut" && (
        <Button asChild size="sm" className="fixed top-2 right-3 z-40 h-9">
          <Link href="/sign-in?next=%2Freels">Sign in</Link>
        </Button>
      )}
      <main className="flex h-[calc(100dvh-3.5rem-env(safe-area-inset-bottom))] flex-col lg:h-dvh">{children}</main>
      <BottomNav />
    </div>
  );
}
