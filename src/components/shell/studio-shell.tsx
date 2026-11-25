"use client";

import { ArrowLeft, BookOpen, BriefcaseBusiness, Clapperboard, Ticket, Wallet, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { NoAccess } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { NotificationsBell } from "@/features/notifications";
import { cn } from "@/lib/utils";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";

const focusRing = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

type StudioItem = { label: string; href: string; icon: LucideIcon };

/** The Studio's own navigation. */
export const STUDIO_NAV: StudioItem[] = [
  { label: "Courses", href: "/studio", icon: BookOpen },
  { label: "Reels", href: "/studio/reels", icon: Clapperboard },
  { label: "Gigs", href: "/studio/gigs", icon: BriefcaseBusiness },
  { label: "Earnings", href: "/studio/earnings", icon: Wallet },
  { label: "Coupons", href: "/studio/coupons", icon: Ticket },
];

const isCurrent = (href: string, pathname: string) => (href === "/studio" ? pathname === "/studio" || pathname.startsWith("/studio/courses") : pathname === href || pathname.startsWith(`${href}/`));

function NavLinks({ pathname, direction }: { pathname: string; direction: "row" | "col" }) {
  return (
    <ul className={cn("flex gap-1", direction === "col" ? "flex-col" : "flex-row")}>
      {STUDIO_NAV.map((item) => {
        const active = isCurrent(item.href, pathname);
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                focusRing,
                active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
              )}
            >
              <item.icon className="size-5" aria-hidden />
              {item.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Studio frame. From 1024 px a sidebar and a wide work area; below that a top bar with the navigation underneath, so a phone can still
 * edit a course. Only creators get in.
 */
export function StudioShell({ children }: { children: ReactNode }) {
  const { me } = useSession();
  const pathname = usePathname() ?? "";

  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:pl-60">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border bg-background lg:flex">
        <div className="px-6 pt-6 pb-2">
          <Link href="/studio" aria-label="Skiller Studio" className={cn("inline-flex rounded-md", focusRing)}>
            <Logo />
          </Link>
          <p className="mt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Studio</p>
        </div>
        <nav aria-label="Studio" className="mt-6 flex-1 px-3">
          <NavLinks pathname={pathname} direction="col" />
        </nav>
        <div className="flex flex-col gap-3 border-t border-border px-4 py-4">
          <Link href="/home" className={cn("flex h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground hover:text-foreground", focusRing)}>
            <ArrowLeft className="size-4" aria-hidden /> Back to Skiller
          </Link>
          <div className="flex items-center justify-between">
            <UserMenu />
            <div className="flex items-center gap-1">
              <NotificationsBell />
              <ThemeToggle />
            </div>
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-border bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/studio" aria-label="Skiller Studio" className={cn("flex min-w-0 items-center gap-2 rounded-md", focusRing)}>
            <Logo size="sm" />
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Studio</span>
          </Link>
          <div className="flex items-center gap-1">
            {/* An arrow alone below sm: the words would push the bar past a 375 px screen. */}
            <Button asChild variant="ghost" size="sm" className="max-sm:size-9 max-sm:px-0">
              <Link href="/home" aria-label="Back to Skiller">
                <ArrowLeft className="size-4 sm:hidden" aria-hidden />
                <span className="max-sm:sr-only">Back to Skiller</span>
              </Link>
            </Button>
            <NotificationsBell />
            <ThemeToggle />
            <UserMenu />
          </div>
        </div>
        <nav aria-label="Studio" className="overflow-x-auto px-3 pb-2">
          <NavLinks pathname={pathname} direction="row" />
        </nav>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 lg:px-8 lg:py-10">
        {me && !me.profile.isCreator ? (
          <NoAccess
            title="Studio is for creators"
            hint="Become a creator to build and sell courses."
            action={
              <Button asChild>
                <Link href="/settings/creator">Become a creator</Link>
              </Button>
            }
          />
        ) : (
          children
        )}
      </main>
    </div>
  );
}
