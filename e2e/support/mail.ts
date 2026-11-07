import { randomUUID } from "node:crypto";
import { urls } from "./ports";
import type { SentMail } from "./fake-resend";

/** A fresh address per test: the API allows only 5 codes per email per 15 minutes. */
export function uniqueEmail(): string {
  return `e2e-${randomUUID()}@example.com`;
}

async function mailTo(email: string): Promise<SentMail[]> {
  const res = await fetch(`${urls.resend}/__mail?to=${encodeURIComponent(email)}`);
  return (await res.json()) as SentMail[];
}

/**
 * The 6-digit code in the newest mail to `email`, waiting for it to arrive (the API queues mail for its worker).
 * Pass `previous` to wait for a newer code than one already used, e.g. a step-up code after sign-in.
 */
export async function latestCode(email: string, previous?: string): Promise<string> {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    const list = await mailTo(email);
    const last = list[list.length - 1];
    const code = last && /\b(\d{6})\b/.exec(last.text)?.[1];
    if (code && code !== previous) return code;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No sign-in code arrived for ${email}`);
}
