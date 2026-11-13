"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/features/auth";
import { UnreadBadge } from "@/features/messaging";
import { cn } from "@/lib/utils";
import { isActive, navItems } from "./nav-items";

/** Phone navigation. Respects the home-indicator safe area. Hidden from 1024 px up, where the sidebar takes over. */
export function BottomNav() {
  const { me } = useSession();
  const pathname = usePathname();
  const items = navItems(me).filter((i) => i.bottom);

  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur supports-[backdrop-filter]:bg-background/85 lg:hidden"
    >
      <ul className="mx-auto flex max-w-xl">
        {items.map((item) => {
          const active = isActive(item.href, pathname);
          return (
            <li key={item.label} className="min-w-0 flex-1">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[0.6875rem] font-medium outline-none transition-colors",
                  "focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/60",
                  active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "absolute top-0 h-0.5 w-8 rounded-full bg-primary transition-opacity",
                    active ? "opacity-100" : "opacity-0",
                  )}
                />
                <span className="relative">
                  <span className="relative">
                  <item.icon className={cn("size-5", active && "text-link")} aria-hidden />
                  {item.badge === "messages" && <UnreadBadge className="absolute -top-1.5 -right-2.5" />}
                </span>
                  {item.badge === "messages" && <UnreadBadge className="absolute -top-1.5 -right-2.5" />}
                </span>
                <span className="max-w-full truncate">{item.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
