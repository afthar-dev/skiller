import type { GigCardData as GigCard, GigPackage, PublicGig } from "@/features/gigs";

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
