import { randomUUID } from "node:crypto";
import { queueState } from "./db";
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

/** How many mails `email` has received so far. Take it just before the step that makes the app send a code. */
export async function mailCount(email: string): Promise<number> {
  return (await mailTo(email)).length;
}

/**
 * The 6-digit code in the first mail to `email` beyond the `count` that were there before the step that triggers it
 * (see mailCount), waiting for it to arrive: the API queues mail for its worker. Counting, not comparing codes, is what keeps
 * a late mail from being confused with the previous one, whose code is already used.
 */
export async function codeAfter(email: string, count: number): Promise<string> {
  // The API's mail worker sends one mail at a time and is cold right after the stack starts, so under four parallel browsers a code can take
  // well over ten seconds. 40 s still ends before the 60 s test timeout.
  const deadline = Date.now() + 40_000;
  while (Date.now() < deadline) {
    const list = await mailTo(email);
    if (list.length > count) {
      const code = /\b(\d{6})\b/.exec(list[count].text)?.[1];
      if (code) return code;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`No sign-in code arrived for ${email} after mail ${count}. Queues now:
${queueState()}`);
}
