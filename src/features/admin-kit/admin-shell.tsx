"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { notFound, usePathname } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { Logo } from "@/components/logo";
import { Loading } from "@/components/page-states";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { UserMenu } from "@/components/shell/user-menu";
import { cn } from "@/lib/utils";
import { ADMIN_HOME, visibleNav } from "./nav";
import { usePermissions } from "./use-permissions";

const focusRing = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

function isCurrent(href: string, pathname: string) {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

function Item({ href, label, icon: Icon, pathname }: { href: string; label: string; icon: typeof ADMIN_HOME.icon; pathname: string }) {
  const active = isCurrent(href, pathname);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium whitespace-nowrap transition-colors",
        focusRing,
        active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
      )}
    >
      <Icon className="size-5" aria-hidden />
      {label}
    </Link>
  );
}

/**
 * The admin frame: a left menu of the groups and entries the member's permissions open, and below 1024 px a top bar with the menu in a
 * scrolling row. A member with no admin permission gets the 404 page, as if `/admin` did not exist. Client-rendered only: it needs the session.
 */
export function AdminShell({ children }: { children: ReactNode }) {
  const { canAny, isAdmin } = usePermissions();
  const pathname = usePathname() ?? "";
  if (!isAdmin) notFound();
  const groups = visibleNav(canAny);

  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:pl-64">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto border-r border-border bg-background lg:flex">
        <div className="px-6 pt-6 pb-2">
          <Link href="/admin" aria-label="Skiller Admin" className={cn("inline-flex rounded-md", focusRing)}>
            <Logo />
          </Link>
          <p className="mt-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">Admin</p>
        </div>
        <nav aria-label="Admin" className="mt-4 flex flex-1 flex-col gap-4 px-3">
          <Item {...ADMIN_HOME} pathname={pathname} />
          {groups.map((g) => (
            <div key={g.label} className="flex flex-col gap-1">
              <p className="px-3 text-xs font-medium tracking-wide text-muted-foreground uppercase">{g.label}</p>
              {g.items.map((i) => (
                <Item key={i.href} {...i} pathname={pathname} />
              ))}
            </div>
          ))}
        </nav>
        <div className="flex flex-col gap-3 border-t border-border px-4 py-4">
          <Link href="/home" className={cn("flex h-11 items-center gap-2 rounded-lg px-2 text-sm text-muted-foreground hover:text-foreground", focusRing)}>
            <ArrowLeft className="size-4" aria-hidden /> Back to Skiller
          </Link>
          <div className="flex items-center justify-between">
            <UserMenu />
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <header className="sticky top-0 z-30 border-b border-border bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/admin" aria-label="Skiller Admin" className={cn("flex items-center gap-2 rounded-md", focusRing)}>
            <Logo size="sm" />
            <span className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Admin</span>
          </Link>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <UserMenu />
          </div>
        </div>
        <nav aria-label="Admin" className="overflow-x-auto px-3 pb-2">
          <ul className="flex gap-1">
            {[ADMIN_HOME, ...groups.flatMap((g) => g.items)].map((i) => (
              <li key={i.href}>
                <Item {...i} pathname={pathname} />
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 lg:px-8 lg:py-10">
        <Suspense fallback={<Loading />}>{children}</Suspense>
      </main>
    </div>
  );
}
