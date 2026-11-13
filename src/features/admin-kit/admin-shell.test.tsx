import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let path = "/admin";
vi.mock("next/navigation", () => ({
  usePathname: () => path,
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
let permissions: string[] = [];
vi.mock("@/features/auth", () => ({
  useSession: () => ({ me: { profile: { handle: "ada", displayName: "Ada Lovelace", isCreator: false }, permissions }, signOut: vi.fn(), reload: vi.fn() }),
}));
vi.mock("@/features/profile", () => ({ useAssetImage: () => null }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));

import { AdminShell } from "./admin-shell";

const sidebar = () => screen.getAllByRole("navigation", { name: "Admin" })[0];

beforeEach(() => {
  path = "/admin";
  permissions = ["user.view"];
});

describe("AdminShell", () => {
  it("lists only the entries the member's permissions open, and drops groups with none", () => {
    permissions = ["user.view", "audit.view"];
    render(<AdminShell>page body</AdminShell>);
    const nav = within(sidebar());
    expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("href", "/admin");
    expect(nav.getByRole("link", { name: "Users" })).toHaveAttribute("href", "/admin/users");
    expect(nav.getByRole("link", { name: "Audit" })).toBeInTheDocument();
    expect(nav.getByRole("link", { name: "Outbox" })).toBeInTheDocument();
    for (const hidden of ["Roles", "Moderation", "Course review", "Categories", "Settings", "Flags"]) {
      expect(nav.queryByRole("link", { name: hidden })).not.toBeInTheDocument();
    }
    expect(nav.getByText("People")).toBeInTheDocument();
    expect(nav.getByText("System")).toBeInTheDocument();
    expect(nav.queryByText("Trust")).not.toBeInTheDocument();
    expect(screen.getByText("page body")).toBeInTheDocument();
  });

  it("opens an entry for any one of its permissions and never from role names", () => {
    permissions = ["rbac.view"];
    render(<AdminShell>x</AdminShell>);
    expect(within(sidebar()).getByRole("link", { name: "Roles" })).toBeInTheDocument();
    expect(within(sidebar()).queryByRole("link", { name: "Users" })).not.toBeInTheDocument();
  });

  it("shows Payouts only to a member who can read the list, not to payout.approve alone", () => {
    permissions = ["payout.approve"];
    const { unmount } = render(<AdminShell>x</AdminShell>);
    expect(within(sidebar()).queryByRole("link", { name: "Payouts" })).not.toBeInTheDocument();
    unmount();
    permissions = ["wallet.view_any"];
    render(<AdminShell>x</AdminShell>);
    expect(within(sidebar()).getByRole("link", { name: "Payouts" })).toBeInTheDocument();
  });

  it("marks the current page and keeps the menu in a second row for phones", () => {
    path = "/admin/users/u1";
    render(<AdminShell>x</AdminShell>);
    expect(within(sidebar()).getByRole("link", { name: "Users" })).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("navigation", { name: "Admin" })).toHaveLength(2);
  });

  it("gives a member with no admin permission the 404 page", () => {
    permissions = ["course.create", "media.upload"];
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect(() => render(<AdminShell>secret</AdminShell>)).toThrow("NEXT_NOT_FOUND");
    expect(screen.queryByText("secret")).not.toBeInTheDocument();
    error.mockRestore();
  });

  it("drops the menu when a permission is removed and the session is re-read", () => {
    permissions = ["user.view", "rbac.view"];
    const { rerender } = render(<AdminShell>x</AdminShell>);
    expect(within(sidebar()).getByRole("link", { name: "Roles" })).toBeInTheDocument();
    permissions = ["user.view"];
    rerender(<AdminShell>x</AdminShell>);
    expect(within(sidebar()).queryByRole("link", { name: "Roles" })).not.toBeInTheDocument();
  });
});
