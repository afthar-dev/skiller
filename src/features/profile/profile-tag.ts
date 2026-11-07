/** The cache tag of one member's public profile page data: what saving an edit expires so the new text shows at once, not after the cache window. */
export const profileTag = (handle: string): string => `profile:${handle.toLowerCase()}`;
