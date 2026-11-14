import * as Sentry from "@sentry/nextjs";
import { sentryOptions } from "@/lib/observability/options";

// Off (no init, no network) unless NEXT_PUBLIC_SENTRY_DSN is set.
const options = sentryOptions(process.env.NEXT_PUBLIC_SENTRY_DSN);
if (options) Sentry.init(options);
