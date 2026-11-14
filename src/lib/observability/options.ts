import type { Breadcrumb, ErrorEvent } from "@sentry/nextjs";
import { parseDsn } from "./dsn";
import { scrubBreadcrumb, scrubEvent, type ScrubbableBreadcrumb, type ScrubbableEvent } from "./scrub";

/**
 * The one set of Sentry options every runtime (browser, Node, edge) starts from. Returns null when no usable DSN is set:
 * the config files then never call Sentry.init, so nothing is captured and nothing goes over the network (the e2e stack runs this way).
 * Traces: 10% in a production build, none elsewhere. No session replay. No default PII.
 */
export function sentryOptions(dsn: string | undefined, nodeEnv: string | undefined = process.env.NODE_ENV) {
  if (!parseDsn(dsn)) return null;
  return {
    dsn,
    sendDefaultPii: false,
    tracesSampleRate: nodeEnv === "production" ? 0.1 : 0,
    // Sentry's event types are structurally richer than the loose shapes the scrubber needs; the scrubber only copies and replaces fields.
    beforeSend: (event: ErrorEvent) => scrubEvent(event as unknown as ScrubbableEvent) as unknown as ErrorEvent | null,
    beforeBreadcrumb: (crumb: Breadcrumb) => scrubBreadcrumb(crumb as unknown as ScrubbableBreadcrumb) as unknown as Breadcrumb | null,
  };
}
