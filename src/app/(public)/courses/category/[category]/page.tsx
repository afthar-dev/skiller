import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseCatalogParams } from "@/features/catalog";
import { CatalogView, getCategories } from "@/features/catalog/server";

type Props = {
  params: Promise<{ category: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

async function findCategory(slug: string) {
  return (await getCategories()).find((c) => c.slug === slug);
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { category } = await params;
  const found = await findCategory(category);
  if (!found) return { title: "Category not found", robots: { index: false } };
  const filtered = Object.keys(await searchParams).length > 0;
  return {
    title: `${found.name} courses`,
    description: `Browse ${found.name} courses on Skiller.`,
    alternates: { canonical: `/courses/category/${found.slug}` },
    ...(filtered ? { robots: { index: false, follow: true } } : {}),
  };
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { category } = await params;
  const found = await findCategory(category);
  if (!found) notFound();
  const query = parseCatalogParams(await searchParams, { category: found.slug });
  return <CatalogView query={query} basePath={`/courses/category/${found.slug}`} categoryName={found.name} />;
}
