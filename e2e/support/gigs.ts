import { randomBytes } from "node:crypto";
import type { APIResponse } from "@playwright/test";
import { withAdmin } from "./admin";
import type { ApiMember } from "./api";
import { ok } from "./creator";
import { randomWord, uploadThumbnail } from "./seed-course";

export type SeededGig = { id: string; slug: string; title: string; word: string };

const key = () => randomBytes(8).toString("hex");

/** A category id for new gigs (the same list courses use). */
export async function firstCategoryId(seller: ApiMember): Promise<string> {
  const categories = await (await ok(await seller.call.get("/v1/categories"), "categories")).json();
  return (categories.items ?? categories)[0].id as string;
}

/**
 * A gig the way a seller leaves one ready to go live: description, a Basic package and a real uploaded cover. `activate` puts it live.
 * The title carries a word of letters only, so a search finds this gig and no other.
 */
export async function seedGig(seller: ApiMember, options: { activate?: boolean; word?: string; title?: string } = {}): Promise<SeededGig> {
  const word = options.word ?? randomWord();
  const title = options.title ?? `${word} brand identity`;
  const coverAssetId = await uploadThumbnail(seller.call);
  const created = await (
    await ok(
      await seller.call.post("/v1/studio/gigs", {
        data: {
          title,
          description: `I design ${word} identities.\n\nPlain words, quick answers.`,
          categoryId: await firstCategoryId(seller),
          tags: ["logo", "branding"],
          packages: [{ tier: "BASIC", name: "Basic", description: "One logo", pricePaise: "150000", deliveryDays: 3, revisions: 1, features: ["Logo file"] }],
          coverAssetId,
        },
        headers: { "idempotency-key": key() },
      }),
      "create gig",
    )
  ).json();
  if (options.activate !== false) await ok(await seller.call.post(`/v1/studio/gigs/${created.id}/activate`), "activate gig");
  return { id: created.id as string, slug: created.slug as string, title, word };
}

export const activateGig = (seller: ApiMember, gigId: string): Promise<APIResponse> => seller.call.post(`/v1/studio/gigs/${gigId}/activate`);

/** A moderator removes a gig for good: one member reports it, the seeded admin upholds the report. */
export async function removeGigByModeration(gigId: string, reporter: ApiMember): Promise<void> {
  await ok(await reporter.call.post("/v1/reports", { data: { targetType: "GIG", targetId: gigId, reason: "SPAM" } }), "report gig");
  await withAdmin(async (admin) => {
    await ok(await admin.post(`/v1/admin/moderation/targets/GIG/${gigId}/uphold`, { data: { note: "e2e: remove this gig" } }), "uphold report");
  });
}
