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
