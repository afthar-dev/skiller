// Stops a production build while any legal copy is still a draft (content/legal/*.md with `status: draft`).
// Only runs its check when VERCEL_ENV=production. Staging builds that must ship drafts set ALLOW_DRAFT_LEGAL=1.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export function draftFiles(dir) {
  return readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .filter((name) => /^status:\s*draft\s*$/m.test(/^---\r?\n([\s\S]*?)\r?\n---/.exec(readFileSync(path.join(dir, name), "utf8"))?.[1] ?? ""));
}

export function checkLegal({ dir, env }) {
  if (env.VERCEL_ENV !== "production") return { ok: true, message: "not a production build; legal copy not checked" };
  const drafts = draftFiles(dir);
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
