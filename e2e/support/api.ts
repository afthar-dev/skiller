import { randomBytes } from "node:crypto";
import type { APIRequestContext, PlaywrightWorkerArgs } from "@playwright/test";

/** The `playwright` worker fixture, or just `{ request }` imported from @playwright/test (for helpers that run outside a test body). */
type Playwright = Pick<PlaywrightWorkerArgs["playwright"], "request">;
import { codeAfter, mailCount, uniqueEmail } from "./mail";
import { urls } from "./ports";
import { randomIp } from "./test";

export type ApiMember = { id: string; email: string; handle: string; displayName: string; call: APIRequestContext };

/** A member made straight through the API (no browser): sign in by email code, then pick a handle. */
export async function apiMember(playwright: Playwright, displayName: string): Promise<ApiMember> {
  const email = uniqueEmail();
  const anon = await playwright.request.newContext({ baseURL: urls.api, extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const before = await mailCount(email);
  const challenge = await (await anon.post("/v1/auth/otp/request", { data: { email } })).json();
  const code = await codeAfter(email, before);
  const verified = await (await anon.post("/v1/auth/otp/verify", { data: { challengeId: challenge.challengeId, code } })).json();
  const handle = `e2e_${randomBytes(5).toString("hex")}`;
  const call = await playwright.request.newContext({
    baseURL: urls.api,
    extraHTTPHeaders: { authorization: `Bearer ${verified.accessToken}`, "x-forwarded-for": randomIp() },
  });
  const res = await call.patch("/v1/me/profile", { data: { displayName, handle }, headers: { "idempotency-key": randomBytes(8).toString("hex") } });
  if (!res.ok()) throw new Error(`Could not set up ${displayName}: ${res.status()} ${await res.text()}`);
  await anon.dispose();
  return { id: verified.user.id as string, email, handle, displayName, call };
}
