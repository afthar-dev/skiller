import { Activity, Banknote, BarChart3, CreditCard, EyeOff, Flag, Gauge, Landmark, Layers, ListChecks, Mail, Percent, ReceiptText, RotateCcw, ScrollText, Settings, ShieldCheck, Tags, Users, Wallet, type LucideIcon } from "lucide-react";

export type AdminNavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Any one of these opens the entry. */
  permissions: readonly string[];
};

export type AdminNavGroup = { label: string; items: AdminNavItem[] };

/**
 * The admin menu, in groups. An entry is added here by the task that builds its page, so the menu never links to a page that is not there.
 * Groups and entries show only for members holding one of the entry's permissions.
 */
export const ADMIN_NAV: AdminNavGroup[] = [
  {
    label: "People",
    items: [
      { label: "Users", href: "/admin/users", icon: Users, permissions: ["user.view"] },
      { label: "Roles", href: "/admin/roles", icon: ShieldCheck, permissions: ["rbac.view"] },
    ],
  },
  {
    label: "Trust",
    items: [
      { label: "Moderation", href: "/admin/moderation", icon: Flag, permissions: ["moderation.review"] },
      { label: "Course review", href: "/admin/courses/review", icon: ListChecks, permissions: ["course.review"] },
      { label: "Content hides", href: "/admin/content", icon: EyeOff, permissions: ["course.review"] },
    ],
  },
  {
    label: "Money",
    items: [
      { label: "Finance", href: "/admin/finance", icon: Landmark, permissions: ["finance.view"] },
      { label: "Orders", href: "/admin/orders", icon: ReceiptText, permissions: ["billing.view_any"] },
      { label: "Refunds", href: "/admin/refunds", icon: RotateCcw, permissions: ["billing.refund"] },
      { label: "Payouts", href: "/admin/payouts", icon: Banknote, permissions: ["wallet.view_any", "payout.approve"] },
      { label: "Payout accounts", href: "/admin/payout-accounts", icon: Wallet, permissions: ["wallet.view_any"] },
      { label: "Plans", href: "/admin/plans", icon: Layers, permissions: ["billing.plans.manage"] },
      { label: "Subscriptions", href: "/admin/subscriptions", icon: CreditCard, permissions: ["billing.view_any"] },
      { label: "Coupons", href: "/admin/coupons", icon: Percent, permissions: ["billing.coupons.manage"] },
    ],
  },
  {
    label: "Growth",
    items: [
      { label: "Campaigns", href: "/admin/campaigns", icon: Mail, permissions: ["campaign.manage"] },
      { label: "Analytics", href: "/admin/analytics", icon: BarChart3, permissions: ["analytics.view"] },
    ],
  },
  {
    label: "System",
    items: [
      { label: "Categories", href: "/admin/categories", icon: Tags, permissions: ["course.categories.manage"] },
      { label: "Settings", href: "/admin/settings", icon: Settings, permissions: ["settings.manage"] },
      { label: "Flags", href: "/admin/flags", icon: Gauge, permissions: ["flags.manage"] },
      { label: "Audit", href: "/admin/audit", icon: ScrollText, permissions: ["audit.view"] },
      { label: "Outbox", href: "/admin/outbox", icon: Layers, permissions: ["audit.view"] },
    ],
  },
];

export const ADMIN_HOME = { label: "Overview", href: "/admin", icon: Activity };

/** The menu this member sees: groups with at least one permitted entry. */
export function visibleNav(canAny: (permissions: readonly string[]) => boolean): AdminNavGroup[] {
  return ADMIN_NAV.map((g) => ({ ...g, items: g.items.filter((i) => canAny(i.permissions)) })).filter((g) => g.items.length > 0);
}
