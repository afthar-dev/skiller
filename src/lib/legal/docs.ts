import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { isLegalSlug, parseLegal, type LegalDoc } from "./parse";

/** A legal document from content/legal, or null for a name that is not one. */
export async function loadLegalDoc(name: string): Promise<LegalDoc | null> {
  if (!isLegalSlug(name)) return null;
  const raw = await readFile(path.join(process.cwd(), "content", "legal", `${name}.md`), "utf8");
  return parseLegal(name, raw);
}
