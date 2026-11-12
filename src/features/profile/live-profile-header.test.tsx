import { renderWithClient } from "@/test/studio-support";
import { describe, expect, it, vi } from "vitest";

vi.mock("./profile-counts", () => ({ ProfileCounts: () => null }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedOut", me: null }) }));

import { LiveProfileHeader } from "./live-profile-header";

const profile = { handle: "ada", displayName: "Ada Lovelace", headline: null, location: null, links: [], followersCount: 0, followingCount: 0, isCreator: false, verifiedAt: null };

describe("LiveProfileHeader", () => {
  it("shows another person's pictures from the URLs the API gives", () => {
    const { container } = renderWithClient(<LiveProfileHeader profile={{ ...profile, avatarUrl: "https://media.test/a.webp", bannerUrl: "https://media.test/b.webp" }} />);
    expect([...container.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toEqual(["https://media.test/b.webp", "https://media.test/a.webp"]);
  });

  it("falls back to initials when the profile has none", () => {
    const { container } = renderWithClient(<LiveProfileHeader profile={{ ...profile, avatarUrl: null, bannerUrl: null }} />);
    expect(container.querySelector("img")).toBeNull();
  });
});
