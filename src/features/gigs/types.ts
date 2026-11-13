import type { components, paths } from "@/lib/api";

type JsonBody<Operation> = Operation extends { responses: { 200: { content: { "application/json": infer Body } } } } ? Body : never;

export type GigCard = components["schemas"]["GigCard"];
export type PublicGig = components["schemas"]["PublicGig"];
export type GigPackage = components["schemas"]["GigPackage"];
export type GigFaq = components["schemas"]["GigFaq"];
export type GigSeller = components["schemas"]["GigSeller"];
export type GigPage = JsonBody<paths["/v1/gigs"]["get"]>;

export const TIER_LABELS: Record<GigPackage["tier"], string> = { BASIC: "Basic", STANDARD: "Standard", PREMIUM: "Premium" };

/** "1 day", "3 days". */
export const days = (n: number): string => `${n} ${n === 1 ? "day" : "days"}`;
/** "No revisions", "1 revision", "3 revisions". */
export const revisions = (n: number): string => (n === 0 ? "No revisions" : `${n} ${n === 1 ? "revision" : "revisions"}`);
