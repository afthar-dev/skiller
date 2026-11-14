import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";

const BOM = String.fromCharCode(0xfeff);
const script = path.resolve(__dirname, "../../../scripts/check-legal-final.mjs");
const dirs: string[] = [];
const SLUGS = ["terms", "privacy", "refunds", "grievance"];
const doc = (status: string) => `---
title: Terms
updated: 2026-11-14
status: ${status}
---
Body
`;
/** The four documents, all `status`; `override` replaces the raw text of chosen files (null removes the file). */
function legalDir(status: string, override: Record<string, string | null> = {}) {
  const dir = mkdtempSync(path.join(tmpdir(), "legal-"));
  dirs.push(dir);
  for (const slug of SLUGS) {
    const text = slug in override ? override[slug] : doc(status);
    if (text !== null) writeFileSync(path.join(dir, `${slug}.md`), text);
  }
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

  it("reads files by the site's own rules: a BOM in front of a final file is fine", () => {
    expect(run(legalDir("final", { terms: BOM + doc("final") }), { VERCEL_ENV: "production" }).status).toBe(0);
  });

  it("fails a draft that hides behind a BOM", () => {
    expect(run(legalDir("final", { terms: BOM + doc("draft") }), { VERCEL_ENV: "production" }).status).toBe(1);
  });

  for (const [label, raw] of [
    ["a quoted status", doc('"final"')],
    ["a capitalised status", doc("Final")],
    ["an unknown status", doc("review")],
    ["no front matter", "just text only"],
    ["a bad date", doc("final").replace("2026-11-14", "yesterday")],
  ] as const) {
    it(`fails ${label}, because the site would answer 500 on that page`, () => {
      const result = run(legalDir("final", { terms: raw }), { VERCEL_ENV: "production" });
      expect(result.status).toBe(1);
      expect(result.stdout).toContain("terms.md");
    });
  }

  it("fails a missing document, and ALLOW_DRAFT_LEGAL does not excuse an unreadable file", () => {
    expect(run(legalDir("final", { refunds: null }), { VERCEL_ENV: "production" }).status).toBe(1);
    expect(run(legalDir("draft", { terms: "no front matter" }), { VERCEL_ENV: "production", ALLOW_DRAFT_LEGAL: "1" }).status).toBe(1);
  });

  it("does not check anything outside production (CI, preview, the e2e build)", () => {
    expect(run(legalDir("draft"), {}).status).toBe(0);
    expect(run(legalDir("draft"), { VERCEL_ENV: "preview" }).status).toBe(0);
  });
});
