import { ApiError, friendlyMessage } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import type { AccountBody, Payout, PayoutAccount } from "./types";

export const dateTimeOf = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
export const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export const PAYOUT_STATUS: Record<Payout["status"], { label: string; hint: string }> = {
  REQUESTED: { label: "Requested", hint: "Waiting for our team to approve it." },
  APPROVED: { label: "Approved", hint: "Approved. The transfer starts shortly." },
  PROCESSING: { label: "Processing", hint: "The transfer is on its way to your account." },
  PAID: { label: "Paid", hint: "Sent to your account." },
  REJECTED: { label: "Rejected", hint: "Not approved. The money is back in your available balance." },
  REVERSED: { label: "Reversed", hint: "The transfer came back. The money is back in your available balance." },
  FAILED: { label: "Failed", hint: "The transfer did not go through." },
  MANUAL_REVIEW: { label: "Under review", hint: "Our team is checking this payout." },
};

export const LEDGER_KIND: Record<string, string> = { AVAILABLE: "Available", PENDING: "Pending", PAYOUT_LOCKED: "In payout" };

/** Payout rules the API words for people: its text is shown as it is. */
const API_WORDS = new Set([
  "INSUFFICIENT_BALANCE",
  "PAYOUT_ACCOUNT_REQUIRED",
  "PAYOUT_ACCOUNT_NOT_VERIFIED",
  "PAYOUT_ACCOUNT_UNDER_REVIEW",
  "PAYOUT_ACCOUNT_COOLDOWN",
  "PAYOUT_ACCOUNT_REJECTED",
  "PAYOUT_GATEWAY_ERROR",
  "CREATOR_REQUIRED",
]);

const moneyIn = (details: unknown, key: string): string | null => {
  const value = (details as Record<string, unknown> | null)?.[key];
  return typeof value === "string" && /^\d+$/.test(value) ? formatPaise(value) : null;
};

/** A sentence for a failed withdrawal or account change. The limits in it come from the API, never from this app. */
export function payoutErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === "PAYOUT_BELOW_MINIMUM") {
      const min = moneyIn(error.details, "minPaise");
      return min ? `${error.message}. The minimum is ${min}.` : error.message;
    }
    if (error.code === "PAYOUT_ABOVE_UPI_LIMIT") {
      const max = moneyIn(error.details, "maxPaise");
      return max ? `${error.message}. The most for UPI is ${max}.` : error.message;
    }
    if (error.code === "PAYOUT_ACCOUNT_COOLDOWN") {
      const until = (error.details as { until?: unknown } | null)?.until;
      return typeof until === "string" ? `${error.message} (until ${dateTimeOf(until)}).` : error.message;
    }
    if (error.code === "PAYOUT_ACCOUNT_SETUP_REQUIRED") return `${error.message}. Add it again below, then try again.`;
    if (API_WORDS.has(error.code)) return error.message;
  }
  return friendlyMessage(error);
}

/** True while payouts are paused after a change of payout account. */
export function inCooldown(account: PayoutAccount, now: Date = new Date()): boolean {
  return Date.parse(account.cooldownEndsAt) > now.getTime();
}

/** Why Withdraw cannot be used with this account, or null when it can. */
export function accountBlock(account: PayoutAccount | null | undefined, now: Date = new Date()): string | null {
  if (!account) return "Add a payout account first. Withdrawals go to it.";
  if (account.status === "PENDING") return "Your payout account is still being verified.";
  if (account.status === "FAILED") return `Your payout account could not be verified${account.failureReason ? `: ${account.failureReason}` : ""}. Add a different one.`;
  if (account.status !== "VERIFIED") return "Add a payout account first. Withdrawals go to it.";
  if (account.underReview) return "Your payout account is under review. Withdrawals resume once our team has checked it.";
  if (inCooldown(account, now)) return `Payouts are paused until ${dateTimeOf(account.cooldownEndsAt)}, after a change of payout account.`;
  return null;
}

export type AccountForm = { type: "BANK" | "UPI"; ifsc: string; accountNumber: string; holderName: string; vpa: string; pan: string };
export type AccountField = "ifsc" | "accountNumber" | "holderName" | "vpa" | "pan";
export type AccountProblems = Partial<Record<AccountField, string>>;

const PAN = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const ACCOUNT_NUMBER = /^[0-9]{9,18}$/;
const VPA = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,63}$/;

/**
 * The request body for the form, or what is wrong with it. Problems name the field only: what was typed (PAN, account number) is never
 * put into a message.
 */
export function buildAccount(v: AccountForm): { body: AccountBody; problems?: undefined } | { body?: undefined; problems: AccountProblems } {
  const problems: AccountProblems = {};
  const pan = v.pan.trim().toUpperCase();
  if (!PAN.test(pan)) problems.pan = "Enter your PAN, 10 characters such as ABCDE1234F.";

  if (v.type === "BANK") {
    const ifsc = v.ifsc.trim().toUpperCase();
    const accountNumber = v.accountNumber.trim();
    const holderName = v.holderName.trim();
    if (!IFSC.test(ifsc)) problems.ifsc = "Enter the 11 character IFSC code of the branch.";
    if (!ACCOUNT_NUMBER.test(accountNumber)) problems.accountNumber = "Enter the account number, 9 to 18 digits.";
    if (holderName.length < 2 || holderName.length > 100) problems.holderName = "Enter the name on the account.";
    if (Object.keys(problems).length > 0) return { problems };
    return { body: { type: "BANK", pan, bank: { ifsc, accountNumber, holderName } } };
  }
  const vpa = v.vpa.trim();
  if (!VPA.test(vpa)) problems.vpa = "Enter a UPI id such as name@bank.";
  if (Object.keys(problems).length > 0) return { problems };
  return { body: { type: "UPI", pan, upi: { vpa } } };
}
