/** Permanent redirects for addresses that moved. Category pages left /courses/ so no course slug can ever be shadowed by them. */
export const legacyRedirects = [{ source: "/courses/category/:category", destination: "/categories/:category", permanent: true }] as const;
