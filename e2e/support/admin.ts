import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { request, type APIRequestContext } from "@playwright/test";
import { codeAfter, mailCount } from "./mail";
import { SUPER_ADMIN_EMAIL, urls } from "./ports";
import { randomIp } from "./test";

/**
 * The seeded super admin is one account with one mailbox, and its sign-in and step-up codes arrive there. Anything that reads those codes
 * (this file and step-up.spec.ts) must therefore take turns, across the worker processes: `adminLock()`.
 * Each holder may keep the session it makes in a file, so most callers reuse one sign-in (a mailbox gets only 5 codes per 15 minutes).
 */
const dir = resolve(__dirname, "../../test-results/stack");
const lockDir = resolve(dir, "admin.lock");
const sessionFile = resolve(dir, "admin-session.json");
const STALE_LOCK_MS = 120_000;
// Step-up lasts five minutes; one minute of margin so a call never starts in the last seconds of it.
const STEP_UP_REUSE_MS = 4 * 60_000;

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Waits for its turn with the admin mailbox. Call the returned function when done. */
export async function adminLock(): Promise<() => void> {
  mkdirSync(dir, { recursive: true });
  for (;;) {
    try {
      mkdirSync(lockDir);
      return () => rmSync(lockDir, { recursive: true, force: true });
    } catch {
      // A holder that died leaves the lock behind: take it over after two minutes.
      try {
        if (Date.now() - statSync(lockDir).mtimeMs > STALE_LOCK_MS) rmSync(lockDir, { recursive: true, force: true });
      } catch {
        // released between the two calls
      }
      await wait(150);
    }
  }
}

type Cached = { accessToken: string; steppedUpAt: number };
const readCached = (): Cached | null => {
  try {
    return existsSync(sessionFile) ? (JSON.parse(readFileSync(sessionFile, "utf8")) as Cached) : null;
  } catch {
    return null;
  }
};
const writeCached = (c: Cached) => writeFileSync(sessionFile, JSON.stringify(c));

async function anon() {
  return request.newContext({ baseURL: urls.api, extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
}

async function signInAdmin(): Promise<string> {
  const api = await anon();
  try {
    const before = await mailCount(SUPER_ADMIN_EMAIL);
    const challenge = await api.post("/v1/auth/otp/request", { data: { email: SUPER_ADMIN_EMAIL } });
    if (!challenge.ok()) throw new Error(`Admin sign-in code request failed: ${challenge.status()} ${await challenge.text()}`);
    const code = await codeAfter(SUPER_ADMIN_EMAIL, before);
    const verified = await api.post("/v1/auth/otp/verify", { data: { challengeId: (await challenge.json()).challengeId, code } });
    if (!verified.ok()) throw new Error(`Admin sign-in failed: ${verified.status()} ${await verified.text()}`);
    return (await verified.json()).accessToken as string;
  } finally {
    await api.dispose();
  }
}

async function stepUp(token: string): Promise<void> {
  const api = await request.newContext({ baseURL: urls.api, extraHTTPHeaders: { authorization: `Bearer ${token}`, "x-forwarded-for": randomIp() } });
  try {
    const before = await mailCount(SUPER_ADMIN_EMAIL);
    const asked = await api.post("/v1/auth/step-up/request");
    if (asked.status() !== 202) throw new Error(`Step-up request failed: ${asked.status()} ${await asked.text()}`);
    const code = await codeAfter(SUPER_ADMIN_EMAIL, before);
    const done = await api.post("/v1/auth/step-up/verify", { data: { challengeId: (await asked.json()).challengeId, code } });
    if (done.status() !== 204) throw new Error(`Step-up failed: ${done.status()} ${await done.text()}`);
  } finally {
    await api.dispose();
  }
}

/**
 * Runs `fn` as the seeded super admin with the admin mailbox to itself. `stepUp: true` makes sure a step-up window is open (refunds,
 * money); approving and flagging courses needs none. The sign-in is kept for the next caller until its token stops working.
 */
export async function withAdmin<T>(fn: (admin: APIRequestContext) => Promise<T>, options: { stepUp?: boolean } = {}): Promise<T> {
  const release = await adminLock();
  try {
    let cached = readCached();
    const open = (token: string) => request.newContext({ baseURL: urls.api, extraHTTPHeaders: { authorization: `Bearer ${token}`, "x-forwarded-for": randomIp() } });
    let call: APIRequestContext | null = null;
    if (cached) {
      call = await open(cached.accessToken);
      if ((await call.get("/v1/me")).status() === 401) {
        await call.dispose();
        call = null;
        cached = null;
      }
    }
    if (!cached || !call) {
      const token = await signInAdmin();
      cached = { accessToken: token, steppedUpAt: 0 };
      call = await open(token);
    }
    if (options.stepUp && Date.now() - cached.steppedUpAt > STEP_UP_REUSE_MS) {
      await stepUp(cached.accessToken);
      cached = { ...cached, steppedUpAt: Date.now() };
    }
    writeCached(cached);
    try {
      return await fn(call);
    } finally {
      await call.dispose();
    }
  } finally {
    release();
  }
}
