export type Header = { key: string; value: string };

/**
 * Headers every response carries (the Content-Security-Policy is per request and comes from src/proxy.ts).
 * HSTS only in production builds: a browser would pin http://localhost otherwise.
 */
export function securityHeaders(production: boolean): Header[] {
  const headers: Header[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
    // Razorpay opens its payment page in a popup that talks back to this window.
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ];
  if (production) headers.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  return headers;
}
