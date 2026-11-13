import type { components, paths } from "@/lib/api";

export type StudioGig = components["schemas"]["Gig"];
export type GigStatus = StudioGig["status"];
export type GigTier = StudioGig["packages"][number]["tier"];
export type GigPackage = StudioGig["packages"][number];
export type GigFaq = StudioGig["faqs"][number];
export type GigPatch = paths["/v1/studio/gigs/{id}"]["patch"]["requestBody"]["content"]["application/json"];
export type CreateGigBody = paths["/v1/studio/gigs"]["post"]["requestBody"]["content"]["application/json"];
export type PackageBody = NonNullable<GigPatch["packages"]>[number];

export const TIERS: GigTier[] = ["BASIC", "STANDARD", "PREMIUM"];
export const TIER_LABELS: Record<GigTier, string> = { BASIC: "Basic", STANDARD: "Standard", PREMIUM: "Premium" };
