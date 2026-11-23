type Redirect = { source: string; destination: string; permanent: true };

/**
 * Permanent redirects for addresses that moved: the category pages (they left /courses/ so no course slug can ever be shadowed by them)
 * and the old Skiller app's addresses, so a bookmark, a shared link or a search result still lands somewhere real.
 * Every destination is a final address, never another row of this table: one hop, no chains.
 */
export const legacyRedirects: readonly Redirect[] = [
  { source: "/courses/category/:category", destination: "/categories/:category", permanent: true },

  // (/reset-password and /verify-email, with or without a token, are in tokenLinkRedirect below: a config redirect would carry a query token along.)
  // The old app's sign-in, sign-up, password and e-mail screens: sign-in is passwordless now, so they all become the one page.
  { source: "/login", destination: "/sign-in", permanent: true },
  { source: "/register", destination: "/sign-in", permanent: true },
  { source: "/verify-otp", destination: "/sign-in", permanent: true },
  { source: "/forgot-password", destination: "/sign-in", permanent: true },
  { source: "/change-password", destination: "/sign-in", permanent: true },

  { source: "/dashboard", destination: "/home", permanent: true },
  { source: "/c/:username", destination: "/u/:username", permanent: true },
  { source: "/billing/plans", destination: "/settings/plan", permanent: true },
  { source: "/billing/me", destination: "/settings/plan", permanent: true },
  { source: "/wallet/:path*", destination: "/studio/earnings", permanent: true },
  { source: "/withdrawals/:path*", destination: "/studio/earnings", permanent: true },
  { source: "/posts/:path*", destination: "/reels", permanent: true },
  { source: "/feed", destination: "/reels", permanent: true },

  // Links the backend writes into notifications and e-mails (stored ones keep them for ever): each lands on the page that shows what it is about.
  { source: "/orders/:id", destination: "/settings/orders", permanent: true },
  { source: "/me/certificates", destination: "/settings/certificates", permanent: true },
  { source: "/me", destination: "/home", permanent: true },
  { source: "/admin/courses/review-queue", destination: "/admin/courses/review", permanent: true },
  { source: "/admin/finance/reconciliation", destination: "/admin/finance", permanent: true },
  { source: "/admin/orders/:id", destination: "/admin/orders", permanent: true },
  { source: "/studio/courses/:id/questions", destination: "/studio/courses/:id/analytics", permanent: true },
  { source: "/studio/courses/:id/reviews", destination: "/studio/courses/:id/analytics", permanent: true },
  { source: "/courses/:slug/reviews", destination: "/courses/:slug", permanent: true },
];

/**
 * The old app's password-reset and e-mail-verification links: /reset-password/<token>, /verify-email/<token>, the bare pages and the
 * ?token=... forms. They all end at the sign-in page. They are answered by the proxy (src/proxy.ts) rather than the table above because a
 * config redirect forwards the query string, which would put a live token in the address of /sign-in (logs, error reports); this one sends none.
 * Returns the destination, or null for any other path.
 */
export function tokenLinkRedirect(pathname: string): string | null {
  return /^\/(reset-password|verify-email)(\/.*)?$/.test(pathname) ? "/sign-in" : null;
}
