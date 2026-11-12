import type { components } from "@/lib/api";

export type Reel = components["schemas"]["Reel"];
export type ReelCreator = components["schemas"]["ReelCreator"];
export type ReelComment = components["schemas"]["ReelComment"];
/** One page of any reel list. For you adds `refreshed`; hashtag pages add the tag and its count. */
export type ReelPage = { items: Reel[]; nextCursor: string | null };
