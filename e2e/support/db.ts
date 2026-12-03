import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ports } from "./ports";

const root = resolve(__dirname, "../..");
const backendDir = resolve(root, process.env.BACKEND_DIR ?? "../skiller-backend");
const isWindows = process.platform === "win32";

/**
 * Runs one SQL statement in the e2e database. Used only for what time would otherwise decide: moving a sale past its hold or a payout
 * account past its 24 hour pause, which the app has no button for and would take days.
 */
export function sql(statement: string): string {
  return execFileSync("docker", ["compose", "-f", "docker-compose.e2e.yml", "exec", "-T", "postgres", "psql", "-U", "skiller", "-d", "skiller", "-At", "-c", statement], {
    cwd: root,
    env: { ...process.env, E2E_PG_PORT: String(ports.pg), E2E_REDIS_PORT: String(ports.redis), E2E_MINIO_PORT: String(ports.minio) },
    encoding: "utf8",
  }).trim();
}

const RELEASE_SCRIPT = `
const { Queue } = require(require.resolve("bullmq", { paths: [process.cwd()] }));
const IORedis = require(require.resolve("ioredis", { paths: [process.cwd()] }));
const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
const queue = new Queue("maintenance", { connection });
queue.add("holds.release", {}, { removeOnComplete: true, removeOnFail: true }).then(() => queue.close()).then(() => connection.quit()).catch((e) => { console.error(e); process.exit(1); });
`;

/** Asks the worker to run its hourly hold release now (the same job, on demand). */
export function runHoldRelease(): void {
  const dir = resolve(root, "test-results/stack");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, "release.cjs");
  writeFileSync(file, RELEASE_SCRIPT);
  execFileSync("node", [file], { cwd: backendDir, env: { ...process.env, REDIS_URL: `redis://localhost:${ports.redis}` }, stdio: "inherit", shell: isWindows });
}

/** Makes a paid order old enough for its seller's share to be released, then has the worker release it. */
export function ageOrder(orderId: string): void {
  if (!/^[0-9a-f-]{36}$/.test(orderId)) throw new Error(`Not an order id: ${orderId}`);
  sql(`UPDATE orders SET "paidAt" = now() - interval '30 days' WHERE id = '${orderId}'`);
  runHoldRelease();
}

/** The payout account of an owner stops being in its 24 hour pause. */
export function endPayoutPause(userId: string): void {
  if (!/^[0-9a-f-]{36}$/.test(userId)) throw new Error(`Not a user id: ${userId}`);
  sql(`UPDATE payout_accounts SET "cooldownUntil" = now() - interval '1 hour' WHERE "ownerId" = '${userId}'`);
}

/** Holds an owner's payout account for review as RazorpayX's name check would (payouts are MANUAL by default, which runs no name check). */
export function holdPayoutAccountForReview(userId: string): void {
  if (!/^[0-9a-f-]{36}$/.test(userId)) throw new Error(`Not a user id: ${userId}`);
  sql(`UPDATE payout_accounts SET "reviewFlag" = 'NAME_MISMATCH', "panNameMatch" = false WHERE "ownerId" = '${userId}'`);
}

const QUEUE_SCRIPT = `
const { Queue } = require(require.resolve("bullmq", { paths: [process.cwd()] }));
const IORedis = require(require.resolve("ioredis", { paths: [process.cwd()] }));
const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
(async () => {
  for (const name of ["mail", "outbox"]) {
    const q = new Queue(name, { connection });
    const counts = await q.getJobCounts("active", "waiting", "delayed", "failed", "completed");
    const jobs = await q.getJobs(["active", "waiting", "delayed", "failed"], 0, 5);
    console.log(name, JSON.stringify(counts), JSON.stringify(jobs.map((j) => ({ id: j.id, to: j.data && j.data.to, tries: j.attemptsMade, reason: j.failedReason, age: Date.now() - j.timestamp }))));
    await q.close();
  }
  await connection.quit();
})().catch((e) => { console.log("queue check failed", e.message); process.exit(0); });
`;

/** For a failure message: what the mail and outbox queues look like right now (a code that never arrives is a queue question). */
export function queueState(): string {
  try {
    const dir = resolve(root, "test-results/stack");
    mkdirSync(dir, { recursive: true });
    const file = resolve(dir, "queues.cjs");
    writeFileSync(file, QUEUE_SCRIPT);
    return execFileSync("node", [file], { cwd: backendDir, env: { ...process.env, REDIS_URL: `redis://localhost:${ports.redis}` }, encoding: "utf8", shell: isWindows }).trim();
  } catch (e) {
    return `queue state unavailable: ${(e as Error).message}`;
  }
}

const FLUSH_VIEWS_SCRIPT = `
const { Queue } = require(require.resolve("bullmq", { paths: [process.cwd()] }));
const IORedis = require(require.resolve("ioredis", { paths: [process.cwd()] }));
const connection = new IORedis(process.env.REDIS_URL, { maxRetriesPerRequest: null });
const queue = new Queue("maintenance", { connection });
queue.add("reels.views.flush", {}, { removeOnComplete: true, removeOnFail: true }).then(() => queue.close()).then(() => connection.quit()).catch((e) => { console.error(e); process.exit(1); });
`;

/** Asks the worker to move reel view counts from Redis to Postgres now (the same job it runs every minute). */
export function flushReelViews(): void {
  const dir = resolve(root, "test-results/stack");
  mkdirSync(dir, { recursive: true });
  const file = resolve(dir, "flush-views.cjs");
  writeFileSync(file, FLUSH_VIEWS_SCRIPT);
  execFileSync("node", [file], { cwd: backendDir, env: { ...process.env, REDIS_URL: `redis://localhost:${ports.redis}` }, stdio: "inherit", shell: isWindows });
}

/**
 * Fills a creator's posting day with `count` published reels (video rows included) so the next reel they post meets the daily limit.
 * `daysAgo` moves them to an earlier day: that is how the day "passes".
 */
export function fillReelDay(userId: string, count: number): void {
  if (!/^[0-9a-f-]{36}$/.test(userId)) throw new Error(`Not a user id: ${userId}`);
  for (let i = 0; i < count; i++) {
    sql(`WITH m AS (
      INSERT INTO media_assets (id, "ownerId", purpose, bucket, status, "objectKey", mime, "declaredSize", "durationSec", "posterKey", "attachedAt", "updatedAt")
      VALUES (gen_random_uuid(), '${userId}', 'REEL', 'PUBLIC', 'READY', 'e2e/filler-' || gen_random_uuid(), 'video/mp4', 10, 5, 'e2e/filler.jpg', now(), now()) RETURNING id)
      INSERT INTO reels (id, "creatorId", "mediaAssetId", caption, hashtags, status, "publishedAt", "updatedAt")
      SELECT gen_random_uuid(), '${userId}', id, 'e2e filler', '{}', 'PUBLISHED', now(), now() FROM m`);
  }
}

/** The posting day of this creator's reels passes: every reel they published goes back two days. */
export function endReelDay(userId: string): void {
  if (!/^[0-9a-f-]{36}$/.test(userId)) throw new Error(`Not a user id: ${userId}`);
  sql(`UPDATE reels SET "publishedAt" = "publishedAt" - interval '2 days' WHERE "creatorId" = '${userId}' AND "publishedAt" IS NOT NULL`);
}
