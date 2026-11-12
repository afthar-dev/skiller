import type { components } from "@/lib/api";
import type { Reel } from "@/features/reels";

export type StudioReel = Reel;
export type AccountAnalytics = components["schemas"]["CreatorReelAnalytics"];
export type SingleAnalytics = components["schemas"]["SingleReelAnalytics"];
export type ReelStatus = Reel["status"];

/** One thing a reel can link to. */
export type LinkChoice = { kind: "course" | "gig"; id: string; title: string };
export type ReelLink = { linkedCourseId: string | null; linkedGigId: string | null };
