/** Parses a Sentry DSN (`https://<key>@<host>/<project>`). Returns null for an empty or malformed one, which keeps Sentry off. */
export function parseDsn(dsn: string | undefined): { origin: string; key: string; project: string } | null {
  if (!dsn) return null;
  try {
    const url = new URL(dsn);
    const project = url.pathname.replace(/^\/+/, "").split("/").pop() ?? "";
    if (!url.username || !project || (url.protocol !== "https:" && url.protocol !== "http:")) return null;
    return { origin: url.origin, key: url.username, project };
  } catch {
    return null;
  }
}

/** The origin events are sent to. Allowed in connect-src. */
export function sentryIngestOrigin(dsn: string | undefined): string | undefined {
  return parseDsn(dsn)?.origin;
}

/** Sentry's endpoint for CSP violation reports, or undefined when Sentry is off. */
export function sentryCspReportUri(dsn: string | undefined): string | undefined {
  const parsed = parseDsn(dsn);
  return parsed ? `${parsed.origin}/api/${parsed.project}/security/?sentry_key=${parsed.key}` : undefined;
}
