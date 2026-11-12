import { render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const reel = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  status: "PUBLISHED",
  caption: "Caption",
  hashtags: [],
  commentsEnabled: true,
  creator: { id: "u1", handle: "maya", displayName: "Maya", avatar: null },
  media: { hls: `https://media.test/${id}/index.m3u8`, poster: `https://media.test/${id}/poster.jpg` },
  counts: { likes: 0, comments: 0, saves: 0, shares: 0, views: 0 },
  ...over,
});

const getHashtag = vi.fn();
vi.mock("@/features/reels/server", async () => {
  const actual = await vi.importActual<typeof import("@/features/reels/server")>("@/features/reels/server").catch(() => null);
  return { getHashtag: (...a: unknown[]) => getHashtag(...a), normaliseTag: (raw: string) => (actual ? actual.normaliseTag(raw) : raw.replace(/^(%23|#)/, "").toLowerCase()) };
});
vi.mock("@/features/reels", () => ({ HashtagReelGrid: ({ tag, sort }: { tag: string; sort: string }) => <p>grid {tag} {sort}</p> }));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

import HashtagPage, { generateMetadata } from "./page";

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;
const props = (tag = "react", sort?: string) => ({ params: Promise.resolve({ tag }), searchParams: Promise.resolve(sort ? { sort } : {}) });
const data = { tag: "react", reelCount: 3, items: [reel("a")], nextCursor: null };

beforeEach(() => {
  getHashtag.mockReset();
  notFound.mockClear();
});

describe("hashtag page", () => {
  it("is a real 404 for a tag nobody used", async () => {
    getHashtag.mockResolvedValue(null);
    await expect(HashtagPage(props("nothing"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });

  it("shows the tag, its count and the Top / Recent switch, Top by default", async () => {
    getHashtag.mockResolvedValue(data);
    render(await HashtagPage(props("%23React")), { wrapper });
    expect(getHashtag).toHaveBeenCalledWith("react", "top");
    expect(screen.getByRole("heading", { level: 1, name: "#react" })).toBeInTheDocument();
    expect(screen.getByText("3 reels")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Top" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Recent" })).toHaveAttribute("href", "/hashtags/react?sort=recent");
    expect(screen.getByText("grid react top")).toBeInTheDocument();
  });

  it("reads the recent order from the address", async () => {
    getHashtag.mockResolvedValue(data);
    render(await HashtagPage(props("react", "recent")), { wrapper });
    expect(getHashtag).toHaveBeenCalledWith("react", "recent");
    expect(screen.getByRole("link", { name: "Recent" })).toHaveAttribute("aria-current", "page");
  });

  it("describes the page for sharing", async () => {
    getHashtag.mockResolvedValue(data);
    const meta = await generateMetadata(props());
    expect(meta.title).toBe("#react reels");
    expect(meta.description).toBe("3 reels tagged #react on Skiller.");
    expect(meta.alternates?.canonical).toBe("/hashtags/react");
    expect(meta.openGraph).toMatchObject({ images: [{ url: "https://media.test/a/poster.jpg" }] });
  });

  it("does not index a missing tag", async () => {
    getHashtag.mockResolvedValue(null);
    expect((await generateMetadata(props("nothing"))).robots).toMatchObject({ index: false });
  });
});
