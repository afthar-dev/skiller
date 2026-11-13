import type { Metadata } from "next";
import { parseGigParams } from "@/features/gigs";
import { GigsView } from "@/features/gigs/server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const raw = await searchParams;
  const query = parseGigParams(raw);
  return {
    title: query.q ? `Gigs for "${query.q}"` : "Gigs",
    description: "Hire Indian creators for design, development, writing and more. Compare packages, then message the seller.",
    alternates: { canonical: "/gigs" },
    // Search and filter pages are for people, not the index.
    ...(Object.keys(raw).length > 0 ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function GigsPage({ searchParams }: Props) {
  return <GigsView query={parseGigParams(await searchParams)} basePath="/gigs" />;
}
