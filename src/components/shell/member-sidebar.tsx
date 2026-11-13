"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "@/components/logo";
import { useSession } from "@/features/auth";
import { UnreadBadge } from "@/features/messaging";
import { NotificationsBell } from "@/features/notifications";
import { cn } from "@/lib/utils";
import { isActive, navItems } from "./nav-items";
import { ThemeToggle } from "./theme-toggle";
import { UserMenu } from "./user-menu";

const focusRing = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

/** Phone top bar: brand on the left, theme and account on the right. */
export function MemberTopBar() {
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/95 px-4 pt-[env(safe-area-inset-top)] backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden">
      <Link href="/home" aria-label="Skiller home" className={cn("rounded-md", focusRing)}>
        <Logo size="sm" />
      </Link>
      <div className="flex items-center gap-1">
        <NotificationsBell />
        <ThemeToggle />
        <UserMenu />
      </div>
    </header>
  );
}

/** Desktop navigation, 1024 px and up. */
export function MemberSidebar() {
  const { me } = useSession();
  const pathname = usePathname();
  return (
    <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-border bg-background lg:flex">
      <div className="px-6 pt-6 pb-8">
        <Link href="/home" aria-label="Skiller home" className={cn("inline-flex rounded-md", focusRing)}>
          <Logo />
        </Link>
      </div>
      <nav aria-label="Primary" className="flex-1 px-3">
        <ul className="flex flex-col gap-1">
          {navItems(me).map((item) => {
            const active = isActive(item.href, pathname);
            return (
              <li key={item.label}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors",
                    focusRing,
                    active
                      ? "bg-foreground text-background"
                      : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  <item.icon className="size-5" aria-hidden />
                  {item.label}
                  {item.badge === "messages" && <UnreadBadge className="ml-auto" />}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="flex items-center justify-between border-t border-border px-4 py-4">
        <UserMenu />
        <div className="flex items-center gap-1">
          <NotificationsBell />
          <ThemeToggle />
        </div>
      </div>
    </aside>
  );
}
