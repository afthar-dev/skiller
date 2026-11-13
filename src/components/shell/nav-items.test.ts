import { describe, expect, it } from "vitest";
import type { Me } from "@/features/auth";
import { isActive, navItems } from "./nav-items";

const base = {
  user: { id: "u1" },
  profile: { userId: "u1", handle: "ada", displayName: "Ada", isCreator: false, updatedAt: "x" },
  roles: [],
  permissions: [],
} as unknown as Me;

const withMe = (patch: { isCreator?: boolean; permissions?: string[] }): Me =>
  ({
    ...base,
    profile: { ...base.profile, isCreator: patch.isCreator ?? false },
    permissions: patch.permissions ?? [],
  }) as Me;

const labels = (me: Me | null) => navItems(me).map((i) => i.label);

describe("navItems", () => {
  it("lists the five decided items in order", () => {
    expect(labels(base)).toEqual(["Home", "Courses", "Reels", "Messages", "Profile"]);
  });
  it("sends Courses to the catalog, Reels to the feed, Messages to the inbox and Profile to the member's page", () => {
    const byLabel = Object.fromEntries(navItems(base).map((i) => [i.label, i.href]));
    expect(byLabel.Home).toBe("/home");
    expect(byLabel.Courses).toBe("/courses");
    expect(byLabel.Reels).toBe("/reels");
    expect(byLabel.Messages).toBe("/messages");
    expect(byLabel.Profile).toBe("/u/ada");
  });
  it("shows Studio only to creators", () => {
    expect(labels(withMe({ isCreator: true }))).toContain("Studio");
    expect(labels(base)).not.toContain("Studio");
  });
  it("sends Studio to the Studio", () => {
    const studio = navItems(withMe({ isCreator: true })).find((i) => i.label === "Studio");
    expect(studio?.href).toBe("/studio");
    expect(isActive("/studio", "/studio/courses/c1/details")).toBe(true);
  });
  it("keeps Studio and Admin out of the phone bottom bar", () => {
    const items = navItems(withMe({ isCreator: true, permissions: ["user.view"] }));
    expect(items.filter((i) => i.bottom).map((i) => i.label)).toEqual(["Home", "Courses", "Reels", "Messages", "Profile"]);
    expect(items.map((i) => i.label)).toEqual(expect.arrayContaining(["Studio", "Admin"]));
  });
  it("sends Admin to /admin and opens it for any admin-area permission", () => {
    expect(navItems(withMe({ permissions: ["payout.approve"] })).find((i) => i.label === "Admin")?.href).toBe("/admin");
    expect(labels(withMe({ permissions: ["campaign.manage"] }))).toContain("Admin");
  });
  it("shows Admin only with an admin-area permission", () => {
    expect(labels(withMe({ permissions: ["course.create", "media.upload"] }))).not.toContain("Admin");
    expect(labels(withMe({ permissions: ["user.view"] }))).toContain("Admin");
  });
  it("still returns the core items when signed out", () => {
    expect(labels(null)).toEqual(["Home", "Courses", "Reels", "Messages", "Profile"]);
  });
});

describe("isActive", () => {
  it("matches the exact path and nested paths", () => {
    expect(isActive("/home", "/home")).toBe(true);
    expect(isActive("/u/ada", "/u/ada/followers")).toBe(true);
    expect(isActive("/home", "/homework")).toBe(false);
  });
  it("marks Reels current on the feed and on a single reel", () => {
    expect(isActive("/reels", "/reels")).toBe(true);
    expect(isActive("/reels", "/reels/abc")).toBe(true);
    expect(isActive("/reels", "/hashtags/learning")).toBe(false);
  });

  it("never marks /soon targets as current", () => {
    expect(isActive("/soon?feature=courses", "/soon")).toBe(false);
  });
  it("marks Courses current on the catalog, a course and a category", () => {
    expect(isActive("/courses", "/courses")).toBe(true);
    expect(isActive("/courses", "/courses/intro")).toBe(true);
    expect(isActive("/courses", "/categories/design")).toBe(true);
  });
});
