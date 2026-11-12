import { ApiError, friendlyMessage } from "@/lib/api";
import { bpsToPercent } from "@/lib/money/format";
import type { MySubscription, Plan, PlanVersion } from "./types";

export const dateLong = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Kolkata" });

const GB = 1024 ** 3;
const MB = 1024 ** 2;

/** Bytes as the API counted them, in the unit a person reads: "1 GB", "2.5 GB", "40 MB". */
export function formatBytes(bytes: number): string {
  if (bytes >= GB) return `${trim(bytes / GB)} GB`;
  return `${trim(bytes / MB)} MB`;
}
const trim = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Usage keys worth showing to a creator, in order. Organization seats belong to organizations. */
export const USAGE_LABELS: [key: string, label: string][] = [
  ["max_published_courses", "Published courses"],
  ["storage_gb", "Storage"],
  ["reels_per_day", "Reels today"],
  ["max_active_gigs", "Active gigs"],
];

export function usageText(usage: MySubscription["usage"][string]): string {
  const show = (n: number) => (usage.unit === "bytes" ? formatBytes(n) : String(n));
  const used = usage.used === null ? "-" : show(usage.used);
  return usage.limit === null ? `${used} of unlimited` : `${used} of ${show(usage.limit)}`;
}

/** 0 to 100 for a progress bar, or null when there is no cap. */
export function usagePercent(usage: MySubscription["usage"][string]): number | null {
  if (usage.limit === null || usage.used === null || usage.limit <= 0) return null;
  return Math.min(100, Math.round((usage.used / usage.limit) * 100));
}

const count = (value: unknown, one: string, many: string): string | null => {
  if (value === null) return `Unlimited ${many}`;
  if (typeof value !== "number") return null;
  return `${value} ${value === 1 ? one : many}`;
};

/** What a plan version gives, as the API states it. */
export function featureLines(version: PlanVersion): string[] {
  const l = version.limits as Record<string, unknown>;
  const lines = [`Platform fee ${bpsToPercent(version.commissionBps)}% of each sale`];
  const push = (line: string | null) => line && lines.push(line);
  push(count(l.max_published_courses, "published course", "published courses"));
  push(l.storage_gb === null ? "Unlimited storage" : typeof l.storage_gb === "number" ? `${l.storage_gb} GB storage` : null);
  push(count(l.reels_per_day, "reel a day", "reels a day"));
  push(count(l.max_active_gigs, "active gig", "active gigs"));
  if (typeof l.analytics_level === "string") push(`${l.analytics_level[0].toUpperCase()}${l.analytics_level.slice(1)} analytics`);
  if (l.creator_coupons === true) push("Creator coupons");
  return lines;
}

/** The version of a plan to show for an interval: that interval's, or the plan's only one (the Free plan has no yearly price). */
export function versionFor(plan: Plan, interval: "MONTH" | "YEAR"): PlanVersion | null {
  return plan.versions.find((v) => v.interval === interval) ?? plan.versions[0] ?? null;
}

/** A price on a yearly footing, only to say whether a plan is a step down from another (the button's words). The API decides what happens. */
const yearlyValue = (v: PlanVersion) => BigInt(v.pricePaise) * (v.interval === "MONTH" ? BigInt(12) : BigInt(1));

export function isStepDown(target: PlanVersion, current: PlanVersion | undefined): boolean {
  return current !== undefined && yearlyValue(target) < yearlyValue(current);
}

export function findVersion(plans: Plan[], versionId: string): { plan: Plan; version: PlanVersion } | null {
  for (const plan of plans) {
    const version = plan.versions.find((v) => v.id === versionId);
    if (version) return { plan, version };
  }
  return null;
}

/** Plan rules the API words for people: its text is shown as it is. */
const API_WORDS = new Set([
  "ALREADY_SUBSCRIBED",
  "SUBSCRIPTION_EXISTS",
  "SUBSCRIPTION_NOT_CANCELLABLE",
  "SUBSCRIPTION_NOT_CHANGEABLE",
  "PAYMENT_PAST_DUE",
  "SAME_PLAN",
  "PLAN_NOT_FOUND",
  "PLAN_VERSION_SUPERSEDED",
  "PLAN_NOT_PURCHASABLE",
  "PLAN_AUDIENCE_MISMATCH",
  "CREATOR_REQUIRED",
]);

export function planErrorText(error: unknown): string {
  if (error instanceof ApiError && API_WORDS.has(error.code)) return error.message;
  return friendlyMessage(error);
}
