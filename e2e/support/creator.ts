import { randomBytes } from "node:crypto";
import type { APIResponse, Page, PlaywrightWorkerArgs } from "@playwright/test";
import { apiMember, type ApiMember } from "./api";
import { codeAfter, enterCode, expect, mailCount } from "./test";

type Playwright = Pick<PlaywrightWorkerArgs["playwright"], "request">;

/** A member made through the API who has become a creator. */
export async function apiCreator(playwright: Playwright, displayName: string): Promise<ApiMember> {
  const member = await apiMember(playwright, displayName);
  const res = await member.call.post("/v1/me/become-creator", { data: { acceptTerms: true } });
  if (!res.ok()) throw new Error(`become creator failed: ${res.status()} ${await res.text()}`);
  return member;
}

/** Every payout account needs a PAN of its own: the same PAN on two accounts puts both under review. */
export function randomPan(): string {
  const letters = (n: number) => Array.from(randomBytes(n), (b) => String.fromCharCode(65 + (b % 26))).join("");
  const digits = Array.from(randomBytes(4), (b) => String(b % 10)).join("");
  return `${letters(5)}${digits}${letters(1)}`;
}

export async function ok(res: APIResponse, what: string): Promise<APIResponse> {
  if (!res.ok()) throw new Error(`${what} failed: ${res.status()} ${await res.text()}`);
  return res;
}

/** Answers the "Confirm it's you" dialog with the code emailed to `email`, if it opens within a few seconds (a step-up lasts five minutes). */
export async function answerStepUp(page: Page, email: string, before: number): Promise<void> {
  const dialog = page.getByRole("dialog", { name: "Confirm it's you" });
  const opened = await dialog.waitFor({ state: "visible", timeout: 5_000 }).then(() => true, () => false);
  if (!opened) return;
  await enterCode(page, await codeAfter(email, before));
  await expect(dialog).toBeHidden();
}

export { mailCount };
