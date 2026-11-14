import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Markdown } from "@/components/markdown";
import { loadLegalDoc } from "@/lib/legal/docs";
import { JsonLd, breadcrumbLd } from "@/lib/seo/json-ld";
import { missingMetadata, pageMetadata } from "@/lib/seo/site";
import { LEGAL_SLUGS, fillPlaceholders, formatUpdated } from "@/lib/legal/parse";

type Props = { params: Promise<{ doc: string }> };

// Only the four documents exist; any other name is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return LEGAL_SLUGS.map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { doc: name } = await params;
  const doc = await loadLegalDoc(name);
  if (!doc) return missingMetadata("Page not found");
  return pageMetadata({
    title: doc.title,
    description: `${doc.title} for Skiller.`,
    path: `/legal/${doc.slug}`,
    // Draft copy must never reach a search engine.
    noindex: doc.status === "draft",
  });
}

export default async function LegalPage({ params }: Props) {
  const { doc: name } = await params;
  const doc = await loadLegalDoc(name);
  if (!doc) notFound();
  const body = fillPlaceholders(doc.body, { name: process.env.GRIEVANCE_OFFICER_NAME, email: process.env.GRIEVANCE_OFFICER_EMAIL });

  return (
    <article className="mx-auto w-full max-w-2xl px-4 py-8 sm:px-6 sm:py-12">
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: doc.title, path: `/legal/${doc.slug}` }])} />
      {doc.status === "draft" && (
        <p role="note" className="mb-6 rounded-md border border-border bg-muted px-3 py-2 text-sm font-semibold">
          Draft, not yet reviewed
        </p>
      )}
      <h1 className="font-display text-3xl font-extrabold tracking-tight">{doc.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">
        Last updated <time dateTime={doc.updated}>{formatUpdated(doc.updated)}</time>
      </p>
      <Markdown source={body} className="mt-6 text-base" headingStart={2} />
    </article>
  );
}
