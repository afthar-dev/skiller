import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { parseCatalogParams } from "@/features/catalog";
import { JsonLd, breadcrumbLd } from "@/lib/seo/json-ld";
import { missingMetadata, pageMetadata } from "@/lib/seo/site";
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
  if (!found) return missingMetadata("Category not found");
  const filtered = Object.keys(await searchParams).length > 0;
  return pageMetadata({
    title: `${found.name} courses`,
    description: `Browse ${found.name} courses on Skiller.`,
    path: `/categories/${found.slug}`,
    noindex: filtered,
  });
}

export default async function CategoryPage({ params, searchParams }: Props) {
  const { category } = await params;
  const found = await findCategory(category);
  if (!found) notFound();
  const query = parseCatalogParams(await searchParams, { category: found.slug });
  return (
    <>
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Courses", path: "/courses" }, { name: found.name, path: `/categories/${found.slug}` }])} />
      <CatalogView query={query} basePath={`/categories/${found.slug}`} categoryName={found.name} />
    </>
  );
}
