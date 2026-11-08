import type { Metadata } from "next";
import { parseCatalogParams } from "@/features/catalog";
import { CatalogView } from "@/features/catalog/server";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const query = parseCatalogParams(await searchParams);
  const filtered = Object.keys(await searchParams).length > 0;
  return {
    title: query.q ? `Courses for "${query.q}"` : "Courses",
    description: "Browse practical courses from Indian creators. Learn at your own pace and earn a certificate.",
    alternates: { canonical: "/courses" },
    // Search and filter pages are for people, not the index.
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function CoursesPage({ searchParams }: Props) {
  const query = parseCatalogParams(await searchParams);
  return <CatalogView query={query} basePath="/courses" />;
}
