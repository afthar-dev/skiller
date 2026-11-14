import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const script = path.resolve(__dirname, "../../../scripts/check-legal-final.mjs");
const dirs: string[] = [];
function legalDir(status: "draft" | "final") {
  const dir = mkdtempSync(path.join(tmpdir(), "legal-"));
  dirs.push(dir);
  writeFileSync(path.join(dir, "terms.md"), `---\ntitle: Terms\nupdated: 2026-11-14\nstatus: ${status}\n---\nBody\n`);
  return dir;
}
const run = (dir: string, env: Record<string, string>) =>
  spawnSync(process.execPath, [script, "--dir", dir], { env: { PATH: process.env.PATH ?? "", ...env } as unknown as NodeJS.ProcessEnv, encoding: "utf8" });

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("check-legal-final", () => {
  it("fails a production build while a file is a draft, naming it", () => {
    const result = run(legalDir("draft"), { VERCEL_ENV: "production" });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("content/legal/terms.md");
  });

  it("passes with ALLOW_DRAFT_LEGAL=1", () => {
    expect(run(legalDir("draft"), { VERCEL_ENV: "production", ALLOW_DRAFT_LEGAL: "1" }).status).toBe(0);
  });

  it("passes when every file is final", () => {
    expect(run(legalDir("final"), { VERCEL_ENV: "production" }).status).toBe(0);
  });

  it("does not check anything outside production (CI, preview, the e2e build)", () => {
    expect(run(legalDir("draft"), {}).status).toBe(0);
    expect(run(legalDir("draft"), { VERCEL_ENV: "preview" }).status).toBe(0);
  });
});
