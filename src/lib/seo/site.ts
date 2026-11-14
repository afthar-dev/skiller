import type { Metadata } from "next";
import { env } from "@/lib/env";

export const SITE_NAME = "Skiller";
export const SITE_DESCRIPTION = "Learn skills, sell what you know and build a professional profile, all in one place.";

/** Paths a search engine must not crawl: signed-in areas and the sign-in flow. */
export const DISALLOWED_PATHS = ["/admin", "/studio", "/settings", "/messages", "/learn", "/learning", "/checkout", "/notifications", "/onboarding", "/sign-in"] as const;

/** `path` ("/courses/x") as a canonical absolute address. */
export const absoluteUrl = (path: string): string => `${env.siteUrl}${path}`;

export type PageMeta = {
  title: string;
  description: string;
  /** Canonical path, starting with "/". */
  path: string;
  type?: "website" | "profile" | "article";
  /** Absolute or site-relative picture addresses; without them the default card (src/app/opengraph-image.tsx) is used. */
  images?: string[];
  /** `noindex, follow`: for filtered, search and list-of-people pages. */
  noindex?: boolean;
  /** Use the title as written, without the " | Skiller" suffix. */
  absoluteTitle?: boolean;
};

/** The one place a page's title, description, canonical, Open Graph and Twitter tags are made, so none of them drifts. */
export function pageMetadata(m: PageMeta): Metadata {
  // An openGraph object on a page replaces the root layout's, file-based image included, so the default card is named here.
  const images = m.images?.length ? m.images : undefined;
  const ogImages = images ? images.map((url) => ({ url })) : [{ url: "/opengraph-image", width: 1200, height: 630, alt: SITE_NAME }];
  return {
    title: m.absoluteTitle ? { absolute: m.title } : m.title,
    description: m.description,
    alternates: { canonical: m.path },
    openGraph: {
      title: m.title,
      description: m.description,
      url: m.path,
      type: m.type ?? "website",
      siteName: SITE_NAME,
      locale: "en_IN",
      images: ogImages,
    },
    twitter: { card: "summary_large_image", title: m.title, description: m.description, images: images ?? ["/twitter-image"] },
    ...(m.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** For a missing or hidden item: the page itself is a 404, and it is kept out of the index. */
export function missingMetadata(title: string): Metadata {
  return { title, robots: { index: false, follow: false } };
}
