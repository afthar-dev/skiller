import { ApiError, fieldErrors, friendlyMessage } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import { rupeesToPaise } from "@/features/studio-courses";
import type { Coupon } from "./types";

/** "20" or "12.5" or "12.50" to basis points ("2000", "1250"), from the characters typed. Null when it is not a percentage. The API decides what is allowed. */
export function percentToBps(text: string): string | null {
  const match = /^\s*(\d{1,3})(?:\.(\d{1,2}))?\s*$/.exec(text);
  if (!match) return null;
  const bps = `${match[1]}${(match[2] ?? "").padEnd(2, "0")}`.replace(/^0+(?=\d)/, "");
  return bps === "0" ? null : bps;
}

/** Basis points as a percentage ("2000" to "20", "1250" to "12.5"). */
export function bpsToPercent(bps: string): string {
  const padded = bps.padStart(3, "0");
  const whole = padded.slice(0, -2).replace(/^0+(?=\d)/, "");
  const fraction = padded.slice(-2).replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : whole;
}

/** What a coupon takes off, in words. */
export function discountText(coupon: Pick<Coupon, "kind" | "value">): string {
  return coupon.kind === "PERCENT" ? `${bpsToPercent(coupon.value)}% off` : `${formatPaise(coupon.value)} off`;
}

/** The last day a coupon works, as the instant the API wants: the end of that day in India. */
export function endOfDayIst(date: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const at = new Date(`${date}T23:59:59+05:30`);
  return Number.isNaN(at.getTime()) ? null : at.toISOString();
}

export type FormValues = { code: string; kind: "PERCENT" | "FLAT"; value: string; scope: "SELLER" | "ITEM"; courseId: string; maxUses: string; lastDay: string };
export type FieldName = "code" | "value" | "course" | "maxUses" | "lastDay";
export type Problems = Partial<Record<FieldName, string>>;

export type Built = { body: import("./types").NewCoupon; problems?: undefined } | { body?: undefined; problems: Problems };

/** The request body for the form, or what is wrong with it. The same rules the API has for shape; whether the discount itself is allowed is its call. */
export function buildCoupon(v: FormValues): Built {
  const problems: Problems = {};
  const code = v.code.trim();
  if (code.length < 3 || code.length > 32) problems.code = "Use 3 to 32 characters.";

  const value = v.kind === "PERCENT" ? percentToBps(v.value) : rupeesToPaise(v.value);
  if (value === null || value === "0") problems.value = v.kind === "PERCENT" ? "Enter a percentage greater than 0, a number such as 20 or 12.5." : "Enter an amount in rupees greater than 0, such as 50 or 49.50.";

  if (v.scope === "ITEM" && !v.courseId) problems.course = "Choose the course this coupon is for.";

  let maxUses: number | undefined;
  if (v.maxUses.trim() !== "") {
    maxUses = /^\d{1,7}$/.test(v.maxUses.trim()) ? Number(v.maxUses.trim()) : NaN;
    if (!(maxUses >= 1 && maxUses <= 1_000_000)) problems.maxUses = "Enter a whole number from 1 to 1,000,000, or leave it empty.";
  }

  let expiresAt: string | undefined;
  if (v.lastDay !== "") {
    expiresAt = endOfDayIst(v.lastDay) ?? undefined;
    if (!expiresAt) problems.lastDay = "Choose a date, or leave it empty.";
  }

  if (Object.keys(problems).length > 0 || value === null) return { problems };
  return {
    body: {
      code,
      kind: v.kind,
      value,
      scope: v.scope,
      ...(v.scope === "ITEM" ? { itemType: "COURSE", itemId: v.courseId } : {}),
      ...(maxUses !== undefined ? { maxUses } : {}),
      ...(expiresAt ? { expiresAt } : {}),
    },
  };
}

const API_FIELD: Record<string, FieldName> = { code: "code", value: "value", itemId: "course", itemType: "course", maxUses: "maxUses", expiresAt: "lastDay" };

export type Refusal = { fields: Problems; message?: string; needsUpgrade?: boolean };

/** Where an error from creating a coupon belongs: next to a field, as a plans prompt, or as one message. */
export function refusalOf(error: unknown): Refusal {
  if (error instanceof ApiError) {
    if (error.code === "COUPON_CODE_TAKEN") return { fields: { code: "That code is already taken. Choose another." } };
    if (error.code === "ENTITLEMENT_LIMIT_REACHED") return { fields: {}, needsUpgrade: true };
    if (error.code === "VALIDATION_FAILED") {
      const fields: Problems = {};
      for (const [name, text] of Object.entries(fieldErrors(error))) {
        const field = API_FIELD[name];
        if (field && !fields[field]) fields[field] = text;
      }
      if (Object.keys(fields).length > 0) return { fields };
    }
    // The API words its own rule refusals for people (what a creator coupon may apply to).
    if (error.code === "COUPON_INVALID") return { fields: {}, message: error.message };
  }
  return { fields: {}, message: friendlyMessage(error) };
}

/** A sentence for a failed delete or switch. */
export function actionError(error: unknown): string {
  if (error instanceof ApiError && error.code === "COUPON_IN_USE") return "This coupon has been used, so it cannot be deleted. Switch it off instead.";
  if (error instanceof ApiError && error.code === "COUPON_NOT_FOUND") return "This coupon is already gone. The list will refresh.";
  return friendlyMessage(error);
}
