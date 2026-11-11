/** The cache tag of one course's public page data (detail, curriculum, reviews): what a new or changed review expires so the page shows it at once. */
export const courseTag = (slug: string): string => `course:${slug}`;
