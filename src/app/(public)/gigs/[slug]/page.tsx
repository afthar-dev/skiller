import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { GigDetail, picturesOf } from "@/features/gigs";
import type { PublicGig } from "@/features/gigs";
import { getGig } from "@/features/gigs/server";
import { env } from "@/lib/env";
import { JsonLd, breadcrumbLd } from "@/lib/seo/json-ld";
import { missingMetadata, pageMetadata } from "@/lib/seo/site";
import { paiseToRupeeDecimal } from "@/lib/money/format";

type Props = { params: Promise<{ slug: string }> };

const describe = (g: PublicGig) => g.description.replace(/\s+/g, " ").trim().slice(0, 160);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const gig = await getGig(slug);
  if (!gig) return missingMetadata("Gig not found");
  const [picture] = picturesOf(gig);
  return pageMetadata({ title: gig.title, description: describe(gig), path: `/gigs/${gig.slug}`, ...(picture ? { images: [picture] } : {}) });
}

/** A Service with one Offer per package. `<` is escaped so no text in the gig can close the script tag. Prices are the API's own values, written as rupees. */
function jsonLd(gig: PublicGig): string {
  const pictures = picturesOf(gig);
  const data = {
    "@context": "https://schema.org",
    "@type": "Service",
    name: gig.title,
    description: describe(gig),
    url: `${env.siteUrl}/gigs/${gig.slug}`,
    ...(pictures.length ? { image: pictures } : {}),
    ...(gig.seller ? { provider: { "@type": "Person", name: gig.seller.displayName, url: `${env.siteUrl}/u/${gig.seller.handle}` } } : {}),
    offers: gig.packages.map((p) => ({
      "@type": "Offer",
      name: p.name,
      ...(p.description ? { description: p.description } : {}),
      price: paiseToRupeeDecimal(p.pricePaise),
      priceCurrency: "INR",
    })),
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function GigPage({ params }: Props) {
  const { slug } = await params;
  const gig = await getGig(slug);
  // Missing, not live, hidden or removed: the API answers 404 for all of them.
  if (!gig) notFound();
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(gig) }} />
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Gigs", path: "/gigs" }, { name: gig.title, path: `/gigs/${gig.slug}` }])} />
      <GigDetail gig={gig} />
    </>
  );
}
