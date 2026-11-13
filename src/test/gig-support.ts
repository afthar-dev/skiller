import type { GigCardData as GigCard, GigPackage, PublicGig } from "@/features/gigs";
import type { StudioGig } from "@/features/studio-gigs";

// Fixtures for the gig tests only; nothing in the app imports this file.

export const NOTICE = "Payments for gigs happen outside Skiller and are not protected by the platform.";

export const pkg = (tier: GigPackage["tier"], over: Partial<GigPackage> = {}): GigPackage => ({
  tier,
  name: `${tier} pack`,
  description: `What ${tier} gives`,
  pricePaise: tier === "BASIC" ? "49900" : tier === "STANDARD" ? "99900" : "249900",
  deliveryDays: tier === "BASIC" ? 3 : 5,
  revisions: 1,
  features: ["Source files", "Print ready"],
  ...over,
});

export const seller = { id: "u1", handle: "ada", displayName: "Ada Lovelace", headline: "Designer", avatarAssetId: null, avatarUrl: null };

export function gig(over: Partial<PublicGig> = {}): PublicGig {
  return {
    id: "g1",
    slug: "logo-design",
    title: "I will design your logo",
    description: "Line one <b>not bold</b>\nLine two",
    categoryId: "cat1",
    tags: ["logo", "branding"],
    coverAssetId: "a1",
    coverUrl: "https://media.test/cover.webp",
    galleryAssetIds: ["a2"],
    galleryUrls: ["https://media.test/g1.webp"],
    packages: [pkg("BASIC"), pkg("STANDARD"), pkg("PREMIUM")],
    faqs: [{ question: "Do you do revisions?", answer: "Yes.\nTwo rounds." }],
    seller,
    publishedAt: "2026-11-01T00:00:00.000Z",
    paymentNotice: NOTICE,
    ...over,
  };
}

export function card(id: string, over: Partial<GigCard> = {}): GigCard {
  return {
    id,
    slug: `gig-${id}`,
    title: `Gig ${id}`,
    categoryId: "cat1",
    tags: [],
    coverAssetId: null,
    coverUrl: null,
    startingPricePaise: "49900",
    sellerId: "u1",
    seller,
    publishedAt: "2026-11-01T00:00:00.000Z",
    ...over,
  };
}

export function studioGig(over: Partial<StudioGig> = {}): StudioGig {
  return {
    id: "g1",
    sellerId: "u1",
    slug: "logo-design",
    title: "Logo design",
    description: "I design logos.",
    categoryId: "cat1",
    tags: ["logo", "branding"],
    status: "DRAFT",
    coverAssetId: null,
    galleryAssetIds: [],
    packages: [pkg("BASIC", { name: "Basic", description: "One logo", pricePaise: "150000", deliveryDays: 3, revisions: 1, features: ["PNG", "SVG"] })],
    faqs: [],
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    publishedAt: null,
    paymentNotice: NOTICE,
    ...over,
  };
}

/** The shape of GET /v1/subscriptions/me that the gig screens read. */
export const gigPlan = (used: number | null, limit: number | null) => ({
  subscriptionId: null,
  plan: { key: "free", versionId: "v1", commissionBps: 2000 },
  status: "ACTIVE",
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  graceEndsAt: null,
  scheduledPlanVersionId: null,
  limits: { max_active_gigs: limit },
  usage: { max_active_gigs: { used, limit, unit: "count" } },
});
