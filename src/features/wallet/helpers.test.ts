import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { accountBlock, buildAccount, payoutErrorText, type AccountForm } from "./helpers";

const err = (code: string, message: string, details: unknown = null, status = 422) => new ApiError({ status, code, message, details });

const bank: AccountForm = { type: "BANK", ifsc: "hdfc0001234", accountNumber: "123456789012", holderName: "Ada Lovelace", vpa: "", pan: "abcde1234f" };
const upi: AccountForm = { type: "UPI", ifsc: "", accountNumber: "", holderName: "", vpa: "ada@okhdfc", pan: "ABCDE1234F" };

describe("payoutErrorText", () => {
  it("adds the API's minimum to the API's message, formatted", () => {
    expect(payoutErrorText(err("PAYOUT_BELOW_MINIMUM", "The amount is below the minimum payout", { minPaise: "50000" }))).toBe("The amount is below the minimum payout. The minimum is ₹500.");
  });
  it("keeps the API's words for the UPI limit and adds its maximum", () => {
    const text = payoutErrorText(err("PAYOUT_ABOVE_UPI_LIMIT", "This amount is above the UPI limit; use a bank account for larger payouts", { maxPaise: "10000000" }));
    expect(text).toContain("This amount is above the UPI limit; use a bank account for larger payouts");
    expect(text).toContain("₹1,00,000");
  });
  it("uses the API's message for the payout rules that are written for people", () => {
    expect(payoutErrorText(err("PAYOUT_ACCOUNT_UNDER_REVIEW", "Your payout account is under review; payouts resume once our team has checked it", null, 409))).toBe(
      "Your payout account is under review; payouts resume once our team has checked it",
    );
    expect(payoutErrorText(err("INSUFFICIENT_BALANCE", "Not enough available balance", null, 409))).toBe("Not enough available balance");
  });
  it("asks the seller to add the account again when the payout method changed", () => {
    expect(payoutErrorText(err("PAYOUT_ACCOUNT_SETUP_REQUIRED", "This payout account must be added again before it can be paid by bank transfer", { method: "MANUAL" }, 409))).toBe(
      "This payout account must be added again before it can be paid by bank transfer. Add it again below, then try again.",
    );
  });
  it("is generic for a network error", () => {
    expect(payoutErrorText(new TypeError("Failed to fetch"))).toMatch(/could not reach the server/i);
  });
});

describe("buildAccount", () => {
  it("builds a bank account body with the identifiers upper-cased", () => {
    expect(buildAccount(bank)).toEqual({ body: { type: "BANK", pan: "ABCDE1234F", bank: { ifsc: "HDFC0001234", accountNumber: "123456789012", holderName: "Ada Lovelace" } } });
  });
  it("builds a UPI body", () => {
    expect(buildAccount(upi)).toEqual({ body: { type: "UPI", pan: "ABCDE1234F", upi: { vpa: "ada@okhdfc" } } });
  });
  it("names what is wrong, without echoing what was typed", () => {
    const { problems } = buildAccount({ ...bank, ifsc: "x", accountNumber: "12", holderName: "A", pan: "nope" });
    expect(Object.keys(problems ?? {}).sort()).toEqual(["accountNumber", "holderName", "ifsc", "pan"]);
    expect(JSON.stringify(problems)).not.toMatch(/nope|"12"/);
    expect(buildAccount({ ...upi, vpa: "no-at-sign" }).problems?.vpa).toBeTruthy();
  });
});

describe("accountBlock", () => {
  const account = (over: Record<string, unknown> = {}) =>
    ({ id: "a", type: "BANK", status: "VERIFIED", holderName: "Ada", ifsc: "HDFC0001234", accountLast4: "9012", vpaMasked: null, panLast4: "234F", panNameMatch: true, failureReason: null, verifiedAt: null, cooldownEndsAt: "2026-01-01T00:00:00.000Z", underReview: false, createdAt: "2026-01-01T00:00:00.000Z", ...over }) as never;
  const now = new Date("2026-11-12T00:00:00Z");
  it("allows a verified account out of its cooldown", () => expect(accountBlock(account(), now)).toBeNull());
  it("asks for an account first", () => expect(accountBlock(null, now)).toMatch(/add a payout account/i));
  it("waits for a pending account", () => expect(accountBlock(account({ status: "PENDING" }), now)).toMatch(/still being verified/i));
  it("gives the reason a failed account failed", () => expect(accountBlock(account({ status: "FAILED", failureReason: "Name mismatch" }), now)).toContain("Name mismatch"));
  it("says the account is under review, before anything else about it", () => expect(accountBlock(account({ underReview: true, cooldownEndsAt: "2026-11-13T00:00:00.000Z" }), now)).toMatch(/under review/i));
  it("says when the cooldown ends", () => expect(accountBlock(account({ cooldownEndsAt: "2026-11-13T00:00:00.000Z" }), now)).toMatch(/paused until .*2026/));
});
