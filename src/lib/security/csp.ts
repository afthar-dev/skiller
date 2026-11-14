export type CspMode = "enforce" | "report-only";

export type CspOptions = {
  nonce: string;
  /** Origin of the API (NEXT_PUBLIC_API_URL). */
  apiOrigin: string;
  /** Hosts that serve images and video segments (CSP_MEDIA_ORIGINS): the public bucket and the playback host. */
  mediaOrigins: string[];
  /** Hosts that take multipart uploads (CSP_STORAGE_ORIGINS). */
  storageOrigins?: string[];
  /** Origin events are sent to, derived from the Sentry DSN. Left out when Sentry is off. */
  sentryIngest?: string;
  /** Where the browser reports violations (Sentry's CSP endpoint). Left out when Sentry is off. */
  reportUri?: string;
  mode: CspMode;
  /** `next dev`: React needs eval for debugging and HMR needs a web socket. Never set in a production build. */
  development?: boolean;
  /** Turn http sub-requests into https. Off for plain-http hosts (localhost, the e2e stack), which would break. */
  upgradeInsecure?: boolean;
};

/** Razorpay Checkout: the script, the frame it draws in and the calls it makes. A popup is its own window and is not covered by this policy. */
const RAZORPAY_SCRIPT = ["https://checkout.razorpay.com"];
/**
 * Razorpay's other hosts (cdn, lumberjack telemetry, ...) change between checkout.js versions, so frames, images and calls may go to any
 * subdomain. Scripts do not: they stay on the nonce and 'strict-dynamic'. Confirmed against the real checkout.js on staging (docs/deploy.md, go-live gate).
 */
const RAZORPAY_ANY = "https://*.razorpay.com";
const RAZORPAY_FRAME = ["https://api.razorpay.com", "https://checkout.razorpay.com", RAZORPAY_ANY];
const RAZORPAY_CONNECT = ["https://api.razorpay.com", "https://checkout.razorpay.com", "https://lumberjack.razorpay.com", RAZORPAY_ANY];

export function cspHeaderName(mode: CspMode): string {
  return mode === "report-only" ? "Content-Security-Policy-Report-Only" : "Content-Security-Policy";
}

/** Reduces each entry to `scheme://host[:port]`; anything that is not an http(s) URL is dropped, so a typo in env cannot widen the policy. */
export function toOrigins(values: readonly (string | undefined)[]): string[] {
  const out = new Set<string>();
  for (const value of values) {
    if (!value) continue;
    try {
      const url = new URL(value.trim());
      if (url.protocol === "https:" || url.protocol === "http:") out.add(url.origin);
    } catch {
      // not a URL: ignored
    }
  }
  return [...out];
}

export function buildCsp(options: CspOptions): { header: string; value: string } {
  const { nonce, mode } = options;
  const api = toOrigins([options.apiOrigin]);
  const media = toOrigins(options.mediaOrigins);
  const storage = toOrigins(options.storageOrigins ?? []);
  const sentry = toOrigins([options.sentryIngest]);
  const dev = options.development === true;

  const directives: [string, string[]][] = [
    ["default-src", ["'self'"]],
    // 'strict-dynamic' lets the nonced framework scripts load the rest (hls.js chunks, the Razorpay loader); the host is the fallback for old browsers.
    ["script-src", ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'", ...RAZORPAY_SCRIPT, ...(dev ? ["'unsafe-eval'"] : [])]],
    // Styles: React writes style attributes, which only 'unsafe-inline' allows. Scripts never get it.
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", ...media, ...storage, RAZORPAY_ANY]],
    ["media-src", ["'self'", "blob:", ...media]],
    ["font-src", ["'self'"]],
    ["connect-src", ["'self'", ...api, ...media, ...storage, ...sentry, ...RAZORPAY_CONNECT, ...(dev ? ["ws:", "wss:"] : [])]],
    ["worker-src", ["'self'", "blob:"]],
    ["frame-src", [...RAZORPAY_FRAME]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'"]],
    ["frame-ancestors", ["'none'"]],
  ];

  const parts = directives.map(([name, sources]) => `${name} ${sources.join(" ")}`);
  if (options.upgradeInsecure) parts.push("upgrade-insecure-requests");
  if (options.reportUri) parts.push(`report-uri ${options.reportUri}`);
  return { header: cspHeaderName(mode), value: parts.join("; ") };
}
