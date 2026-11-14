import * as Sentry from "@sentry/nextjs";
import { z } from "zod";
import { sentryOptions } from "@/lib/observability/options";

// Runs before any app code, so before the first schema is built. Without this zod tests whether `new Function` works to speed up
// parsing, and a strict Content-Security-Policy reports that probe as a violation (the policy has no 'unsafe-eval').
z.config({ jitless: true });

// Off (no init, no network) unless NEXT_PUBLIC_SENTRY_DSN is set. No session replay.
const options = sentryOptions(process.env.NEXT_PUBLIC_SENTRY_DSN);
if (options) Sentry.init(options);

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
