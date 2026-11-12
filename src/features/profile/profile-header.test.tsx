import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("./profile-counts", () => ({ ProfileCounts: () => null }));

import { ProfileHeader } from "./profile-header";

const profile = { handle: "ada", displayName: "Ada Lovelace", headline: null, location: null, links: [], followersCount: 0, followingCount: 0, isCreator: false, verifiedAt: null };

describe("ProfileHeader images", () => {
  it("shows initials and a colour banner without images", () => {
    const { container } = render(<ProfileHeader profile={profile} />);
    expect(screen.getByTestId("avatar-initials")).toHaveTextContent("AL");
    expect(container.querySelector("img")).toBeNull();
  });

  it("shows the avatar and banner from the given URLs", () => {
    const { container } = render(<ProfileHeader profile={profile} avatarUrl="https://media.test/a.webp" bannerUrl="https://media.test/b.webp" />);
    const srcs = [...container.querySelectorAll("img")].map((i) => i.getAttribute("src"));
    expect(srcs).toEqual(["https://media.test/b.webp", "https://media.test/a.webp"]);
    expect(screen.queryByTestId("avatar-initials")).not.toBeInTheDocument();
  });

  it("falls back to initials and the colour block when an image fails to load", () => {
    const { container } = render(<ProfileHeader profile={profile} avatarUrl="https://media.test/a.webp" bannerUrl="https://media.test/b.webp" />);
    for (const img of [...container.querySelectorAll("img")]) fireEvent.error(img);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByTestId("avatar-initials")).toHaveTextContent("AL");
  });
});
