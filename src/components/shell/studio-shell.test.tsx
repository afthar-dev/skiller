import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

let path = "/studio";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
let session: { me: unknown };
vi.mock("@/features/auth", () => ({ useSession: () => ({ ...session, signOut: vi.fn() }) }));
vi.mock("@/features/profile", () => ({ useAssetImage: () => null }));
vi.mock("next-themes", () => ({ useTheme: () => ({ resolvedTheme: "light", setTheme: vi.fn() }) }));

import { StudioShell } from "./studio-shell";

const me = (isCreator: boolean) => ({ profile: { handle: "ada", displayName: "Ada Lovelace", isCreator }, permissions: [] });

beforeEach(() => {
  path = "/studio";
  session = { me: me(true) };
});

describe("StudioShell", () => {
  it("frames the page for a creator, with the Studio navigation and a way back", () => {
    render(
      <StudioShell>
        <p>page body</p>
      </StudioShell>,
    );
    expect(screen.getByText("page body")).toBeInTheDocument();
    expect(screen.getAllByRole("navigation", { name: "Studio" })).toHaveLength(2);
    expect(screen.getAllByRole("link", { name: "Courses" })[0]).toHaveAttribute("aria-current", "page");
    expect(screen.getAllByRole("link", { name: /Back to Skiller/ })[0]).toHaveAttribute("href", "/home");
  });

  it("keeps Courses current inside a course", () => {
    path = "/studio/courses/c1/curriculum";
    render(<StudioShell>x</StudioShell>);
    expect(screen.getAllByRole("link", { name: "Courses" })[0]).toHaveAttribute("aria-current", "page");
  });

  it("sends a member who is not a creator to become one", () => {
    session = { me: me(false) };
    render(
      <StudioShell>
        <p>page body</p>
      </StudioShell>,
    );
    expect(screen.queryByText("page body")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Become a creator" })).toHaveAttribute("href", "/settings/creator");
  });
});
