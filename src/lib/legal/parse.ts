export const LEGAL_SLUGS = ["terms", "privacy", "refunds", "grievance"] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];

export type LegalDoc = { slug: LegalSlug; title: string; updated: string; status: "draft" | "final"; body: string };

export function isLegalSlug(value: string): value is LegalSlug {
  return (LEGAL_SLUGS as readonly string[]).includes(value);
}

/** Reads the front matter (`title`, `updated`, `status`) of a legal file. A file that lacks one of them is an error, not a blank page. */
export function parseLegal(slug: LegalSlug, raw: string): LegalDoc {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
  if (!match) throw new Error(`content/legal/${slug}.md has no front matter`);
  const meta: Record<string, string> = {};
  for (const line of match[1].split(/\r?\n/)) {
    const at = line.indexOf(":");
    if (at > 0) meta[line.slice(0, at).trim()] = line.slice(at + 1).trim();
  }
  const { title, updated, status } = meta;
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(updated ?? "") || (status !== "draft" && status !== "final")) {
    throw new Error(`content/legal/${slug}.md needs title, updated (YYYY-MM-DD) and status (draft or final) in its front matter`);
  }
  return { slug, title, updated, status, body: match[2].trim() };
}

/** Puts the grievance officer's name and email (from env) where the copy has {{GRIEVANCE_OFFICER_NAME}} and {{GRIEVANCE_OFFICER_EMAIL}}. */
export function fillPlaceholders(body: string, officer: { name?: string; email?: string }): string {
  return body
    .replaceAll("{{GRIEVANCE_OFFICER_NAME}}", officer.name?.trim() || "to be announced")
    .replaceAll("{{GRIEVANCE_OFFICER_EMAIL}}", officer.email?.trim() ? `[${officer.email.trim()}](mailto:${officer.email.trim()})` : "to be announced");
}

/** "14 November 2026" for a YYYY-MM-DD date (fixed zone: the date is a calendar date, not a moment). */
export function formatUpdated(updated: string): string {
  return new Date(`${updated}T00:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}
