import { cache } from "react";
import { ApiError } from "@/lib/api";
import { publicFetch } from "@/lib/api/server";
import type { HashtagSort } from "./queries";
import type { Reel, ReelPage } from "./types";

/** Server-side reads for the shareable reel pages. Server components only (publicFetch is server-only). */

export const reelTag = (id: string) => `reel:${id}`;
export const hashtagTag = (tag: string) => `hashtag:${tag}`;

/** A tag from a URL ("react", "#React", "%23REACT") the way it is stored: no #, lower case. Null when nothing is left. */
export function normaliseTag(raw: string): string | null {
  let text = raw;
  try {
    text = decodeURIComponent(raw);
  } catch {
    // Not valid percent-encoding: use it as written; the API judges the tag.
  }
  const tag = text.trim().replace(/^#/, "").normalize("NFC").toLowerCase();
  return tag.length > 0 && tag.length <= 200 ? tag : null;
}

/** A 400 or 404 from the API means "no such thing" for a page; anything else is a real failure. */
const missing = (error: unknown): boolean => error instanceof ApiError && (error.status === 404 || error.status === 400);

/** A reel anyone can watch, as the public sees it. Null when there is no such reel or it is not published (hidden, removed, deleted). */
export const getReel = cache(async (id: string): Promise<Reel | null> => {
  try {
    const reel = await publicFetch<Reel>(`/v1/reels/${encodeURIComponent(id)}`, { tags: [reelTag(id)] });
    return reel && reel.status === "PUBLISHED" ? reel : null;
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
});

export type HashtagPage = ReelPage & { tag: string; reelCount: number };

/** The first page of a hashtag. Null when the tag is not valid or no published reel carries it. */
export const getHashtag = cache(async (tag: string, sort: HashtagSort): Promise<HashtagPage | null> => {
  try {
    const page = await publicFetch<HashtagPage>(`/v1/hashtags/${encodeURIComponent(tag)}/reels?sort=${sort}&limit=20`, { tags: [hashtagTag(tag)] });
    return page && (page.reelCount > 0 || page.items.length > 0) ? page : null;
  } catch (error) {
    if (missing(error)) return null;
    throw error;
  }
});
