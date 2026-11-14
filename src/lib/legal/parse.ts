import { parseFrontMatter } from "./front-matter.mjs";
export const LEGAL_SLUGS = ["terms", "privacy", "refunds", "grievance"] as const;
export type LegalSlug = (typeof LEGAL_SLUGS)[number];

export type LegalDoc = { slug: LegalSlug; title: string; updated: string; status: "draft" | "final"; body: string };

export function isLegalSlug(value: string): value is LegalSlug {
  return (LEGAL_SLUGS as readonly string[]).includes(value);
}

/** Reads the front matter (`title`, `updated`, `status`) of a legal file. A file that lacks one of them is an error, not a blank page. */
export function parseLegal(slug: LegalSlug, raw: string): LegalDoc {
  return { slug, ...parseFrontMatter(`${slug}.md`, raw) };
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
