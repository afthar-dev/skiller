import { randomBytes } from "node:crypto";
import { request, type APIRequestContext, type PlaywrightWorkerArgs } from "@playwright/test";
import { withAdmin } from "./admin";
import { apiMember, type ApiMember } from "./api";
import { ok } from "./creator";
import { fakeCheckout } from "./fake-checkout";
import { signUpTo } from "./learner";
import { codeAfter, mailCount } from "./mail";
import { urls } from "./ports";
import { expect, newDevice, randomIp, trackToken } from "./test";
import type { Browser } from "@playwright/test";

type Playwright = Pick<PlaywrightWorkerArgs["playwright"], "request">;

/**
 * A member made through the API who holds these platform roles ("super_admin" is the admin, "moderator" and "finance_admin" are the staff
 * roles the seed makes). The grants are made by the seeded super admin, which needs its step-up; its mailbox is taken in turns (withAdmin).
 */
export async function staffMember(playwright: Playwright, displayName: string, roleKeys: string[]): Promise<ApiMember> {
  const member = await apiMember(playwright, displayName);
  await withAdmin(
    async (admin) => {
      for (const roleKey of roleKeys) await ok(await admin.post(`/v1/admin/users/${member.id}/roles`, { data: { roleKey } }), `grant ${roleKey}`);
    },
    { stepUp: true },
  );
  return member;
}

/** Opens a five minute step-up window for an API member: the code goes to their own address. */
export async function apiStepUp(member: ApiMember): Promise<void> {
  const before = await mailCount(member.email);
  const asked = await member.call.post("/v1/auth/step-up/request");
  if (asked.status() !== 202) throw new Error(`Step-up request failed: ${asked.status()} ${await asked.text()}`);
  const code = await codeAfter(member.email, before);
  const done = await member.call.post("/v1/auth/step-up/verify", { data: { challengeId: (await asked.json()).challengeId, code } });
  if (done.status() !== 204) throw new Error(`Step-up failed: ${done.status()} ${await done.text()}`);
}

/** A bearer-token API client, with a client address of its own. */
export function asToken(token: string): Promise<APIRequestContext> {
  return request.newContext({ baseURL: urls.api, extraHTTPHeaders: { authorization: `Bearer ${token}`, "x-forwarded-for": randomIp() } });
}

/** A brand-new learner buys the course in their own browser, and is left with an API client of their own. */
export async function buyCourse(browser: Browser, viewport: { width: number; height: number }, slug: string) {
  const context = await newDevice(browser, viewport);
  try {
    const page = await context.newPage();
    await fakeCheckout(page);
    const token = trackToken(page);
    const { email } = await signUpTo(page, `/courses/${slug}`);
    await page.getByRole("button", { name: "Buy course" }).click();
    await page.getByRole("button", { name: /^Pay/ }).click();
    await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible({ timeout: 30_000 });
    const bearer = token();
    const orders = await (await ok(await page.request.get(`${urls.api}/v1/orders`, { headers: { authorization: `Bearer ${bearer}` } }), "orders")).json();
    return { email, orderId: orders.items[0].id as string, call: await asToken(bearer) };
  } finally {
    await context.close();
  }
}

export const idempotencyKey = () => randomBytes(8).toString("hex");
