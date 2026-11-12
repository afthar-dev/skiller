import type { Reel } from "./types";

// Fixtures for the reels tests only; nothing in the app imports this file.

export function reel(id: string, over: Partial<Reel> = {}): Reel {
  return {
    id,
    status: "PUBLISHED",
    caption: `Caption of ${id} #learning`,
    hashtags: ["learning"],
    commentsEnabled: true,
    publishedAt: "2026-11-13T09:00:00.000Z",
    createdAt: "2026-11-13T08:00:00.000Z",
    failureReason: null,
    creator: { id: `u-${id}`, handle: `maker_${id}`, displayName: `Maker ${id}`, avatar: null },
    media: { hls: `https://media.test/${id}/index.m3u8`, poster: `https://media.test/${id}/poster.jpg` },
    counts: { likes: 5, comments: 2, saves: 1, shares: 0, views: 120 },
    course: null,
    gig: null,
    likedByMe: false,
    savedByMe: false,
    ...over,
  };
}
