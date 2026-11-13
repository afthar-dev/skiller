import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let pathname = "/home";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

let meValue: unknown = null;
vi.mock("@/features/auth", () => ({ useSession: () => ({ me: meValue }) }));

vi.mock("@/features/messaging", () => ({ UnreadBadge: () => null }));

import { BottomNav } from "./bottom-nav";

const me = (isCreator: boolean, permissions: string[] = []) => ({
  user: { id: "u1" },
  profile: { userId: "u1", handle: "ada", displayName: "Ada", isCreator },
  roles: [],
  permissions,
});

beforeEach(() => {
  pathname = "/home";
  meValue = me(false);
});

const links = () => within(screen.getByRole("navigation", { name: /primary/i })).getAllByRole("link");

describe("BottomNav", () => {
  it("shows the five items in order", () => {
    render(<BottomNav />);
    expect(links().map((l) => l.textContent)).toEqual(["Home", "Courses", "Reels", "Messages", "Profile"]);
  });
  it("marks only the current route with aria-current=page", () => {
    render(<BottomNav />);
    const current = links().filter((l) => l.getAttribute("aria-current") === "page");
    expect(current.map((l) => l.textContent)).toEqual(["Home"]);
  });
  it("follows the route", () => {
    pathname = "/u/ada";
    render(<BottomNav />);
    expect(links().find((l) => l.getAttribute("aria-current") === "page")?.textContent).toBe("Profile");
  });
  it("keeps five items for a creator: Studio lives in the sidebar and user menu only", () => {
    meValue = me(true);
    render(<BottomNav />);
    expect(links().map((l) => l.textContent)).toEqual(["Home", "Courses", "Reels", "Messages", "Profile"]);
  });
  it("keeps five items for an admin creator too", () => {
    meValue = me(true, ["user.view"]);
    render(<BottomNav />);
    expect(links()).toHaveLength(5);
  });
  it("never shows Admin without admin permissions", () => {
    render(<BottomNav />);
    expect(links().map((l) => l.textContent)).not.toContain("Admin");
  });
});
