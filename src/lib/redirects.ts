type Redirect = { source: string; destination: string; permanent: true };

/**
 * Permanent redirects for addresses that moved: the category pages (they left /courses/ so no course slug can ever be shadowed by them)
 * and the old Skiller app's addresses, so a bookmark, a shared link or a search result still lands somewhere real.
 * Every destination is a final address, never another row of this table: one hop, no chains.
 */
export const legacyRedirects: readonly Redirect[] = [
  { source: "/courses/category/:category", destination: "/categories/:category", permanent: true },

  // The old app's sign-in, sign-up, password and e-mail screens: sign-in is passwordless now, so they all become the one page.
  { source: "/login", destination: "/sign-in", permanent: true },
  { source: "/register", destination: "/sign-in", permanent: true },
  { source: "/verify-otp", destination: "/sign-in", permanent: true },
  { source: "/forgot-password", destination: "/sign-in", permanent: true },
  { source: "/reset-password/:token", destination: "/sign-in", permanent: true },
  { source: "/change-password", destination: "/sign-in", permanent: true },
  { source: "/verify-email/:token", destination: "/sign-in", permanent: true },

  { source: "/dashboard", destination: "/home", permanent: true },
  { source: "/c/:username", destination: "/u/:username", permanent: true },
  { source: "/billing/plans", destination: "/settings/plan", permanent: true },
  { source: "/billing/me", destination: "/settings/plan", permanent: true },
  { source: "/wallet/:path*", destination: "/studio/earnings", permanent: true },
  { source: "/withdrawals/:path*", destination: "/studio/earnings", permanent: true },
  { source: "/posts/:path*", destination: "/reels", permanent: true },
  { source: "/feed", destination: "/reels", permanent: true },
];
