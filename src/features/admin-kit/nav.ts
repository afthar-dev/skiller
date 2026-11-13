import { Activity, EyeOff, Flag, Gauge, Layers, ListChecks, ScrollText, Settings, ShieldCheck, Tags, Users, type LucideIcon } from "lucide-react";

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
