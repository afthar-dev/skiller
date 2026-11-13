const dateTime = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

/** A timestamp from the API as staff read it, in IST, the platform's clock. "—" when there is none. */
export function formatDateTime(iso: string | null | undefined): string {
  return iso ? dateTime.format(new Date(iso)) : "—";
}

export function formatDate(iso: string | null | undefined): string {
  return iso ? date.format(new Date(iso)) : "—";
}

/** Any JSON value as indented text, for showing audit rows and payloads. Never markup: callers render it inside <pre>. */
export function prettyJson(value: unknown): string {
  if (value === undefined) return "";
  try {
    return JSON.stringify(value, null, 2) ?? "";
  } catch {
    return String(value);
  }
}

/**
 * An `<input type=datetime-local>` value ("2026-11-14T18:00") read as IST, the platform's clock, whatever the browser's zone is,
 * as the ISO instant the API wants. `undefined` for blank or not a date.
 */
export function istToIso(local: string): string | undefined {
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(:\d{2})?$/.exec(local.trim());
  if (!m) return undefined;
  const d = new Date(`${m[1]}${m[2] ?? ":00"}+05:30`);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}
