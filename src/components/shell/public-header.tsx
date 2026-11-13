"use client";

import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { ThemeToggle } from "./theme-toggle";

/** Header for public pages. Always renders a working signed-out state, even when the API is unreachable. */
export function PublicHeader() {
  const { status } = useSession();
  const signedIn = status === "signedIn";
  return (
    <header className="sticky top-0 z-30 border-b border-border/70 bg-background/90 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          aria-label="Skiller home"
          className="rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60"
        >
          <Logo />
        </Link>
        {/* Tight on a 375 px phone: logo, two links, the theme switch and one account button must all fit, so the paddings are small below 640 px. */}
        <div className="flex items-center gap-0 sm:gap-2">
          <Button asChild variant="ghost" className="px-2 sm:px-4">
            <Link href="/courses">Courses</Link>
          </Button>
          <Button asChild variant="ghost" className="px-2 sm:px-4">
            <Link href="/gigs">Gigs</Link>
          </Button>
          <ThemeToggle />
          {signedIn ? (
            <Button asChild className="px-2.5 sm:px-4">
              <Link href="/home">Open Skiller</Link>
            </Button>
          ) : (
            <>
              <Button asChild variant="ghost" className="hidden sm:inline-flex">
                <Link href="/sign-in">Sign in</Link>
              </Button>
              <Button asChild className="px-2.5 sm:px-4">
                <Link href="/sign-in">Get started</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
