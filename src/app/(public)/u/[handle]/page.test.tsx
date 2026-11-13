import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const publicFetch = vi.fn();
vi.mock("@/lib/api/server", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, publicFetch: (...a: unknown[]) => publicFetch(...a) };
});
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ me: null, status: "signedOut" }), onSessionEnded: () => () => undefined }));
vi.mock("@/features/profile/profile-actions", () => ({ ProfileActions: () => <button>Follow</button> }));

import ProfilePage, { generateMetadata } from "./page";

const profile = {
  userId: "u1",
  handle: "ada",
  displayName: "Ada Lovelace",
  headline: "Analytical engine programmer",
  about: "I write the first programs.",
  avatarAssetId: null,
  bannerAssetId: null,
  location: "London",
  links: [{ label: "Site", url: "https://ada.example.com" }],
  followersCount: 3,
  followingCount: 2,
  isCreator: true,
  verifiedAt: null,
  updatedAt: "2026-01-01T00:00:00.000Z",
  experience: [{ id: "e1", title: "Engineer", company: "Babbage & Co", startDate: "2020-03-01", endDate: null, description: null }],
  education: [{ id: "d1", school: "Home", degree: null, field: null, startYear: 1830, endYear: 1835 }],
  skills: ["Maths", "Notes"],
  portfolio: [{ id: "p1", title: "Notes on the engine", url: "https://example.com/notes", mediaAssetId: null, description: null }],
  // Must never be rendered even if a faulty response carried them.
  email: "ada@private.example",
  allowMessagesFrom: "EVERYONE",
};

// The counts in the header read the query cache, so the page needs a client around it, as the app provides.
const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

const props = (handle = "ada") => ({ params: Promise.resolve({ handle }) });

beforeEach(() => {
  publicFetch.mockReset();
  notFound.mockClear();
});

describe("profile page", () => {
  it("calls notFound when the profile does not exist", async () => {
    publicFetch.mockResolvedValue(null);
    await expect(ProfilePage(props("nobody"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
    expect(publicFetch).toHaveBeenCalledWith("/v1/profiles/nobody", { tags: ["profile:nobody"] });
  });

  it("renders the public sections", async () => {
    publicFetch.mockResolvedValue(profile);
    render(await ProfilePage(props("ada")), { wrapper });
    expect(screen.getByRole("heading", { level: 1, name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.getByText("@ada")).toBeInTheDocument();
    expect(screen.getByText("Engineer")).toBeInTheDocument();
    expect(screen.getByText("Maths")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /3 followers/i })).toHaveAttribute("href", "/u/ada/followers");
  });

  it("never outputs the owner's email or message setting, in markup or JSON-LD", async () => {
    publicFetch.mockResolvedValue(profile);
    const { container } = render(await ProfilePage(props("ada")), { wrapper });
    expect(container.innerHTML).not.toContain("ada@private.example");
    expect(container.innerHTML).not.toContain("allowMessagesFrom");
    expect(container.innerHTML).not.toContain("EVERYONE");
  });

  it("adds ProfilePage JSON-LD", async () => {
    publicFetch.mockResolvedValue(profile);
    const { container } = render(await ProfilePage(props("ada")), { wrapper });
    const script = container.querySelector('script[type="application/ld+json"]');
    const data = JSON.parse(script!.textContent!);
    expect(data["@type"]).toBe("ProfilePage");
    expect(data.mainEntity).toMatchObject({ "@type": "Person", name: "Ada Lovelace", url: "http://site.test/u/ada" });
  });

  it("shows an empty state when nothing has been added", async () => {
    publicFetch.mockResolvedValue({ ...profile, about: null, experience: [], education: [], skills: [], portfolio: [] });
    render(await ProfilePage(props("ada")), { wrapper });
    expect(screen.getByText(/nothing here yet/i)).toBeInTheDocument();
  });

  it("generateMetadata sets the title and canonical url", async () => {
    publicFetch.mockResolvedValue(profile);
    const meta = await generateMetadata(props("ADA"));
    expect(meta.title).toBe("Ada Lovelace (@ada)");
    expect(meta.alternates?.canonical).toBe("/u/ada");
  });

  it("generateMetadata for a missing profile does not index it", async () => {
    publicFetch.mockResolvedValue(null);
    const meta = await generateMetadata(props("nobody"));
    expect(meta.robots).toMatchObject({ index: false });
  });
});
