import { NextResponse, type NextRequest } from "next/server";
import { sentryCspReportUri, sentryIngestOrigin } from "@/lib/observability/dsn";
import { buildCsp } from "@/lib/security/csp";
import { tokenLinkRedirect } from "@/lib/redirects";
import { indexableRequest } from "@/lib/seo/is-indexable-host";
import { cspSettings } from "@/lib/security/settings";

/** Next 16's middleware. Gives every page response a fresh nonce and the Content-Security-Policy that goes with it. */
export function proxy(request: NextRequest) {
  // Old password-reset and verify-email links: one permanent hop to /sign-in, with the query (and any token in it) dropped.
  const legacy = tokenLinkRedirect(request.nextUrl.pathname);
  if (legacy) return NextResponse.redirect(new URL(legacy, request.url), 308);

  const nonce = btoa(crypto.randomUUID());
  const s = cspSettings();
  const { header, value } = buildCsp({
    nonce,
    apiOrigin: s.apiOrigin,
    mediaOrigins: s.mediaOrigins,
    storageOrigins: s.storageOrigins,
    sentryIngest: sentryIngestOrigin(s.sentryDsn),
    reportUri: sentryCspReportUri(s.sentryDsn),
    mode: s.mode,
    development: s.development,
    upgradeInsecure: s.upgradeInsecure,
  });

  // Next reads the nonce out of the request's own policy header and puts it on its scripts; pages read x-nonce.
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set(header, value);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(header, value);
  // Only the production site is for search engines; a preview, staging or any other address says so on every response.
  if (!indexableRequest(request.headers.get("host"))) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: [
    {
      source: "/((?!_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
