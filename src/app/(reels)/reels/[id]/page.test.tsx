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

const getReel = vi.fn();
vi.mock("@/features/reels/server", () => ({ getReel: (...a: unknown[]) => getReel(...a) }));
vi.mock("@/features/reels", () => ({ ReelsView: (props: unknown) => ({ type: "ReelsView", props }) }));
const notFound = vi.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
vi.mock("next/navigation", () => ({ notFound: () => notFound() }));

import ReelPage, { generateMetadata } from "./page";

const props = (id = "r1") => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  getReel.mockReset();
  notFound.mockClear();
});

describe("reel page", () => {
  it("is a real 404 for a reel that is missing, hidden or deleted", async () => {
    getReel.mockResolvedValue(null);
    await expect(ReelPage(props("gone"))).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalled();
  });

  it("opens the feed on that reel", async () => {
    getReel.mockResolvedValue(reel("r1"));
    const element = (await ReelPage(props())) as unknown as { props: { kind: string; first: { id: string } } };
    expect(element.props.kind).toBe("forYou");
    expect(element.props.first.id).toBe("r1");
  });

  it("describes the reel for sharing: title, description, thumbnail and video", async () => {
    getReel.mockResolvedValue(reel("r1", { caption: "How to cut a perfect dovetail #woodworking", creator: { id: "u1", handle: "maya", displayName: "Maya", avatar: null } }));
    const meta = await generateMetadata(props());
    expect(meta.title).toBe("How to cut a perfect dovetail #woodworking");
    expect(meta.alternates?.canonical).toBe("/reels/r1");
    expect(meta.openGraph).toMatchObject({
      type: "video.other",
      url: "/reels/r1",
      images: [{ url: "https://media.test/r1/poster.jpg" }],
      videos: [{ url: "https://media.test/r1/index.m3u8" }],
    });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image" });
  });

  it("falls back to the creator's name when there is no caption, and shortens a long one", async () => {
    getReel.mockResolvedValueOnce(reel("r2", { caption: "  ", creator: { id: "u1", handle: "maya", displayName: "Maya", avatar: null } }));
    expect((await generateMetadata(props("r2"))).title).toBe("Reel by Maya");
    getReel.mockResolvedValueOnce(reel("r3", { caption: "word ".repeat(60) }));
    const long = String((await generateMetadata(props("r3"))).title);
    expect(long.length).toBeLessThanOrEqual(70);
    expect(long.endsWith("…")).toBe(true);
  });

  it("does not index a reel that is not there", async () => {
    getReel.mockResolvedValue(null);
    expect((await generateMetadata(props("gone"))).robots).toMatchObject({ index: false });
  });
});
