import { BookOpen, Clapperboard, House, MessageCircle, ShieldCheck, Store, UserRound, type LucideIcon } from "lucide-react";
import type { Me } from "@/features/auth";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Permission that unlocks this entry, when it is permission gated. */
  permission?: string;
  /** Shown in the phone bottom bar. Studio and Admin stay in the sidebar and user menu only. */
  bottom: boolean;
  /** A count shown on the entry. */
  badge?: "messages";
};

/** Any one of these opens the Admin entry. They are the platform's admin-area permissions. */
export const ADMIN_PERMISSIONS = [
  "user.view",
  "user.suspend",
  "user.revoke_sessions",
  "rbac.view",
  "rbac.manage",
  "role.grant",
  "audit.view",
  "moderation.review",
  "course.review",
  "course.manage_any",
  "course.categories.manage",
  "billing.view_any",
  "billing.refund",
  "billing.plans.manage",
  "billing.coupons.manage",
  "finance.view",
  "finance.reconcile",
  "wallet.view_any",
  "payout.approve",
  "campaign.manage",
  "settings.manage",
  "flags.manage",
  "analytics.view",
] as const;

export function navItems(me: Me | null): NavItem[] {
  const items: NavItem[] = [
    { label: "Home", href: "/home", icon: House, bottom: true },
    { label: "Courses", href: "/courses", icon: BookOpen, bottom: true },
    { label: "Reels", href: "/reels", icon: Clapperboard, bottom: true },
    { label: "Messages", href: "/messages", icon: MessageCircle, bottom: true, badge: "messages" },
    { label: "Profile", href: me ? `/u/${me.profile.handle}` : "/home", icon: UserRound, bottom: true },
  ];
  if (me?.profile.isCreator) {
    items.push({ label: "Studio", href: "/studio", icon: Store, bottom: false });
  }
  const adminPermission = ADMIN_PERMISSIONS.find((p) => me?.permissions.includes(p));
  if (adminPermission) {
    items.push({ label: "Admin", href: "/admin", icon: ShieldCheck, permission: adminPermission, bottom: false });
  }
  return items;
}

/** True when `pathname` is the item's page or inside it. "Arrives soon" targets are never current. */
export function isActive(href: string, pathname: string): boolean {
  const path = href.split("?")[0];
  if (path === "/soon") return false;
  // Category pages live at /categories/<slug> (not under /courses, so no course slug can be shadowed) but belong to Courses.
  if (path === "/courses" && pathname.startsWith("/categories/")) return true;
  return pathname === path || pathname.startsWith(`${path}/`);
}
