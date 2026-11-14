import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, rmSync, writeFileSync } from "node:fs";
import type { Server } from "node:http";
import { resolve } from "node:path";
import { RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_WEBHOOK_SECRET, RAZORPAYX_WEBHOOK_SECRET, startFakeRazorpay } from "./fake-razorpay";
import { startFakeResend } from "./fake-resend";
import { ports, SUPER_ADMIN_EMAIL, urls } from "./ports";

const root = resolve(__dirname, "../..");
const backendDir = resolve(root, process.env.BACKEND_DIR ?? "../skiller-backend");
const logDir = resolve(root, "test-results/stack");
const isWindows = process.platform === "win32";

const secret = "e2e-secret-e2e-secret-e2e-secret-0123456789";
// The same value on both sides: it is how the API knows a request comes from the web server (and which visitor it is for).
const ssrSecret = "e2e-ssr-secret-e2e-ssr-secret-0123456789";
const dbUrl = `postgresql://skiller:skiller@localhost:${ports.pg}/skiller`;

const backendEnv: NodeJS.ProcessEnv = {
  ...process.env,
  NODE_ENV: "development",
  PORT: String(ports.api),
  DATABASE_URL: dbUrl,
  REDIS_URL: `redis://localhost:${ports.redis}`,
  JWT_SECRET: secret,
  OTP_PEPPER: `${secret}-otp`,
  PLAYBACK_SECRET: `${secret}-playback`,
  CORS_ORIGINS: urls.web,
  WEB_BASE_URL: urls.web,
  COOKIE_DOMAIN: "localhost",
  R2_ACCOUNT_ID: "test",
  R2_ACCESS_KEY_ID: "minioadmin",
  R2_SECRET_ACCESS_KEY: "minioadmin",
  R2_PUBLIC_BUCKET: "skiller-public",
  R2_PRIVATE_BUCKET: "skiller-private",
  R2_ENDPOINT: `http://localhost:${ports.minio}`,
  R2_PUBLIC_BASE_URL: `http://localhost:${ports.minio}/skiller-public`,
  R2_PLAYBACK_BASE_URL: "http://localhost:8787",
  RESEND_API_KEY: "re_e2e",
  RESEND_FROM_ADDRESS: "Skiller <no-reply@skiller.test>",
  RESEND_WEBHOOK_SECRET: "whsec_dGVzdHNlY3JldA==",
  RESEND_BASE_URL: urls.resend,
  // Razorpay is the fake in fake-razorpay.ts; the key and webhook secret are the ones it signs with.
  RAZORPAY_KEY_ID,
  RAZORPAY_KEY_SECRET,
  RAZORPAY_WEBHOOK_SECRET,
  RAZORPAY_BASE_URL: `${urls.razorpay}/v1`,
  SSR_SHARED_SECRET: ssrSecret,
  RAZORPAYX_ACCOUNT_NUMBER: "2323230000000001",
  RAZORPAYX_WEBHOOK_SECRET,
  SUPER_ADMIN_EMAIL,
  // One proxy hop: the API takes the client IP from X-Forwarded-For, so each test can have its own address
  // and the per-IP limits (20 codes per 15 minutes) never couple unrelated tests.
  TRUST_PROXY: "1",
  LOG_LEVEL: "warn",
  // Video lessons are transcoded by ffmpeg; the worker finds it here.
  FFMPEG_PATH: process.env.FFMPEG_PATH ?? "D:\\tools\\ffmpeg\\bin\\ffmpeg.exe",
  FFPROBE_PATH: process.env.FFPROBE_PATH ?? "D:\\tools\\ffmpeg\\bin\\ffprobe.exe",
};

const webEnv: NodeJS.ProcessEnv = {
  ...process.env,
  NEXT_PUBLIC_API_URL: urls.api,
  NEXT_PUBLIC_SITE_URL: urls.web,
  // Only this build exposes the test hook for the step-up flow; ordinary builds never set it.
  NEXT_PUBLIC_E2E_HOOKS: "1",
  SSR_SHARED_SECRET: ssrSecret,
  // The policy is enforced here, as in production, and allows the hosts production would: the public bucket and the playback
  // host (images and video) and the bucket's endpoint (multipart uploads).
  CSP_MODE: "enforce",
  CSP_MEDIA_ORIGINS: `http://localhost:${ports.minio},http://localhost:8787`,
  CSP_STORAGE_ORIGINS: `http://localhost:${ports.minio}`,
  // The e2e build is never a production deployment: it must not trip the production-only checks (env values, final legal copy).
  VERCEL_ENV: "",
  // The sitemap feed is cached an hour in production; every test here seeds its own data, so it must not be cached.
  SITEMAP_CACHE_SECONDS: "0",
  E2E_DIST_DIR: ".next-e2e",
};

const BUCKETS_SCRIPT = `
// Run from the backend directory, which has the S3 client.
const { S3Client, CreateBucketCommand, PutBucketPolicyCommand } = require(require.resolve("@aws-sdk/client-s3", { paths: [process.cwd()] }));
const s3 = new S3Client({ region: "auto", endpoint: process.env.R2_ENDPOINT, forcePathStyle: true, credentials: { accessKeyId: process.env.R2_ACCESS_KEY_ID, secretAccessKey: process.env.R2_SECRET_ACCESS_KEY } });
(async () => {
  for (const Bucket of [process.env.R2_PUBLIC_BUCKET, process.env.R2_PRIVATE_BUCKET]) {
    try { await s3.send(new CreateBucketCommand({ Bucket })); } catch (e) { if (!/BucketAlready/.test(e.name)) throw e; }
  }
  const Bucket = process.env.R2_PUBLIC_BUCKET;
  const Policy = JSON.stringify({ Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: "*", Action: ["s3:GetObject"], Resource: ["arn:aws:s3:::" + Bucket + "/*"] }] });
  await s3.send(new PutBucketPolicyCommand({ Bucket, Policy }));
})().catch((e) => { console.error(e); process.exit(1); });
`;

const children: ChildProcess[] = [];
let resend: Server | undefined;
let razorpay: Server | undefined;

function log(msg: string) {
  console.log(`[e2e stack] ${msg}`);
}

function run(cmd: string, args: string[], opts: { cwd: string; env?: NodeJS.ProcessEnv; label: string }) {
  log(opts.label);
  execFileSync(cmd, args, { cwd: opts.cwd, env: opts.env ?? process.env, stdio: "inherit", shell: isWindows });
}

function start(name: string, cmd: string, args: string[], cwd: string, env: NodeJS.ProcessEnv): ChildProcess {
  mkdirSync(logDir, { recursive: true });
  const out = openSync(resolve(logDir, `${name}.log`), "w");
  const child = spawn(cmd, args, { cwd, env, stdio: ["ignore", out, out], shell: isWindows, windowsHide: true });
  children.push(child);
  log(`started ${name} (pid ${child.pid})`);
  return child;
}

function killTree(child: ChildProcess) {
  if (!child.pid || child.exitCode !== null) return;
  try {
    if (isWindows) execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    else process.kill(-child.pid);
  } catch {
    // already gone
  }
}

async function waitFor(url: string, label: string, ms = 120_000) {
  const deadline = Date.now() + ms;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
      last = `HTTP ${res.status}`;
    } catch (e) {
      last = (e as Error).message;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${label} did not become ready at ${url}: ${last}. See ${logDir}`);
}

const compose = (...args: string[]) =>
  run("docker", ["compose", "-f", "docker-compose.e2e.yml", ...args], {
    cwd: root,
    env: { ...process.env, E2E_PG_PORT: String(ports.pg), E2E_REDIS_PORT: String(ports.redis), E2E_MINIO_PORT: String(ports.minio) },
    label: `docker compose ${args.join(" ")}`,
  });

async function teardown() {
  log("stopping");
  children.forEach(killTree);
  await new Promise<void>((r) => (resend ? resend.close(() => r()) : r()));
  await new Promise<void>((r) => (razorpay ? razorpay.close(() => r()) : r()));
  if (process.env.E2E_KEEP_SERVICES === "1") return; // faster reruns while developing; remove them with `pnpm e2e:down`
  try {
    compose("down", "-v", "--remove-orphans");
  } catch (e) {
    console.error("docker compose down failed", e);
  }
}

/** Playwright global setup: backing services, fake Resend, migrated and seeded backend (API + worker), built web app. */
export default async function setup() {
  if (!existsSync(backendDir)) throw new Error(`Backend not found at ${backendDir}. Set BACKEND_DIR.`);
  try {
    compose("up", "-d", "--wait", "postgres", "redis");
    compose("up", "-d", "minio");
    // A reused Redis would still hold the last run's sign-in limits (5 codes per email per 15 minutes).
    compose("exec", "-T", "redis", "redis-cli", "flushall");
    resend = await startFakeResend(ports.resend);
    razorpay = await startFakeRazorpay(ports.razorpay, urls.api);
    rmSync(resolve(logDir, "admin-session.json"), { force: true });

    if (process.env.E2E_BUILD_BACKEND === "1" || !existsSync(resolve(backendDir, "dist/main.js"))) {
      run("pnpm", ["build"], { cwd: backendDir, env: backendEnv, label: "building backend" });
    }
    // MinIO starts empty; the API and worker expect the two buckets R2 would have, and the public one readable by anyone (thumbnails).
    mkdirSync(logDir, { recursive: true });
    const bucketsFile = resolve(logDir, "buckets.cjs");
    writeFileSync(bucketsFile, BUCKETS_SCRIPT);
    run("node", [bucketsFile], { cwd: backendDir, env: backendEnv, label: "creating buckets" });
    run("pnpm", ["exec", "prisma", "migrate", "deploy"], { cwd: backendDir, env: backendEnv, label: "migrating" });
    run("node", ["dist/release/prisma/seed.js"], { cwd: backendDir, env: backendEnv, label: "seeding" });

    start("api", "node", ["dist/main.js"], backendDir, backendEnv);
    start("worker", "node", ["dist/worker.js"], backendDir, backendEnv);
    await waitFor(`${urls.api}/v1/health`, "API");

    if (process.env.E2E_SKIP_WEB_BUILD !== "1" || !existsSync(resolve(root, ".next-e2e/BUILD_ID"))) {
      run("pnpm", ["exec", "next", "build"], { cwd: root, env: webEnv, label: "building web" });
    }
    // Next keeps fetched API data (the sitemap feed is cached for an hour) in the build folder across runs; a new stack starts with none.
    rmSync(resolve(root, ".next-e2e/cache/fetch-cache"), { recursive: true, force: true });
    start("web", "pnpm", ["exec", "next", "start", "-p", String(ports.web)], root, webEnv);
    await waitFor(`${urls.web}/`, "web app");
  } catch (e) {
    await teardown();
    throw e;
  }
  return teardown;
}
