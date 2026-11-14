import type { Metadata } from "next";
import { parseGigParams } from "@/features/gigs";
import { pageMetadata } from "@/lib/seo/site";
import { GigsView } from "@/features/gigs/server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const raw = await searchParams;
  const query = parseGigParams(raw);
  return pageMetadata({
    title: query.q ? `Gigs for "${query.q}"` : "Gigs",
    description: "Hire Indian creators for design, development, writing and more. Compare packages, then message the seller.",
    path: "/gigs",
    // Search and filter pages are for people, not the index.
    noindex: Object.keys(raw).length > 0,
  });
}

export default async function GigsPage({ searchParams }: Props) {
  return <GigsView query={parseGigParams(await searchParams)} basePath="/gigs" />;
}
