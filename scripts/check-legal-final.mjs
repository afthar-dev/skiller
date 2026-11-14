// Stops a production build while any legal copy is still a draft (content/legal/*.md with `status: draft`) or while a file cannot be read by the site.
// Only runs its check when VERCEL_ENV=production. Staging builds that must ship drafts set ALLOW_DRAFT_LEGAL=1.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseFrontMatter } from "../src/lib/legal/front-matter.mjs";

// The four documents the site serves (LEGAL_SLUGS in src/lib/legal/parse.ts).
const REQUIRED = ["terms", "privacy", "refunds", "grievance"];

/** Reads every legal file with the same parser the site uses. `broken` are files the site would refuse (it would answer 500), `drafts` those with status: draft. */
export function inspectLegal(dir) {
  const drafts = [];
  const broken = [];
  const names = readdirSync(dir).filter((name) => name.endsWith(".md"));
  for (const slug of REQUIRED) if (!names.includes(`${slug}.md`)) broken.push(`${slug}.md: file is missing`);
  for (const name of names) {
    try {
      if (parseFrontMatter(name, readFileSync(path.join(dir, name), "utf8")).status === "draft") drafts.push(name);
    } catch (error) {
      broken.push(`${name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  return { drafts, broken };
}

export function checkLegal({ dir, env }) {
  if (env.VERCEL_ENV !== "production") return { ok: true, message: "not a production build; legal copy not checked" };
  const { drafts, broken } = inspectLegal(dir);
  // A file the site cannot read is never allowed, not even with ALLOW_DRAFT_LEGAL: those pages would answer 500.
  if (broken.length > 0) return { ok: false, message: `Legal copy cannot be read, the pages would fail: ${broken.join("; ")}.` };
  if (drafts.length === 0) return { ok: true, message: "legal copy is final" };
  if (env.ALLOW_DRAFT_LEGAL === "1") return { ok: true, message: `ALLOW_DRAFT_LEGAL=1: shipping draft legal copy (${drafts.join(", ")})` };
  return {
    ok: false,
    message: `Legal copy is still a draft: ${drafts.map((d) => `content/legal/${d}`).join(", ")}. Replace it with the reviewed text and set status: final. (Staging only: ALLOW_DRAFT_LEGAL=1.)`,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dirArg = process.argv.indexOf("--dir");
  const dir = dirArg > -1 ? process.argv[dirArg + 1] : path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "content", "legal");
  const result = checkLegal({ dir, env: process.env });
  console.log(`check-legal-final: ${result.message}`);
  if (!result.ok) process.exit(1);
}
