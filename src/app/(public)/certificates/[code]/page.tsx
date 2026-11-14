import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { cache } from "react";
import { BadgeCheck, ShieldAlert } from "lucide-react";
import { publicFetch, visitorIp } from "@/lib/api/server";
import type { paths } from "@/lib/api";
import { missingMetadata, pageMetadata } from "@/lib/seo/site";

type Verified = paths["/v1/certificates/{code}"]["get"]["responses"][200]["content"]["application/json"];

type Props = { params: Promise<{ code: string }> };

/**
 * What the code proves, null for an unknown code. Never cached (the API answers no-store): a certificate revoked by a refund must stop
 * verifying at once. The visitor's address goes along so the API's per-IP limit applies to the visitor, not to this server. One read
 * serves the metadata and the page.
 */
const getCertificate = cache(async (code: string) =>
  publicFetch<Verified>(`/v1/certificates/${encodeURIComponent(code)}`, {
    revalidate: 0,
    tags: [`certificate:${code}`],
    clientIp: await visitorIp(),
  }),
);

const formatDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(iso));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { code } = await params;
  const certificate = await getCertificate(code);
  if (!certificate) return missingMetadata("Certificate not found");
  return pageMetadata({
    title: `Certificate: ${certificate.courseTitle}`,
    description: `Verification of a Skiller certificate for ${certificate.courseTitle}.`,
    path: `/certificates/${encodeURIComponent(code)}`,
    // A revoked certificate is not something to find through search.
    noindex: certificate.status === "REVOKED",
  });
}

export default async function CertificatePage({ params }: Props) {
  const { code } = await params;
  const certificate = await getCertificate(code);
  if (!certificate) notFound();
  const revoked = certificate.status === "REVOKED";

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 sm:px-6 lg:py-16">
      <div className="flex flex-col items-center gap-3 text-center">
        {revoked ? (
          <ShieldAlert aria-hidden className="size-12 text-error" />
        ) : (
          <BadgeCheck aria-hidden className="size-12 text-green-700 dark:text-green-400" />
        )}
        <h1 className="font-display text-3xl font-black tracking-tight">{revoked ? "Revoked" : "This certificate is valid"}</h1>
        <p className="text-muted-foreground">
          {revoked ? "This certificate is no longer valid. It was withdrawn by the issuer." : "Skiller issued this certificate for completing the course below."}
        </p>
      </div>

      <dl className="mt-8 divide-y divide-border rounded-xl border border-border text-sm">
        <div className="flex flex-col gap-1 p-4 sm:flex-row sm:justify-between sm:gap-6">
          <dt className="text-muted-foreground">Awarded to</dt>
          <dd className="font-semibold break-words sm:text-right">{certificate.learnerName}</dd>
        </div>
        <div className="flex flex-col gap-1 p-4 sm:flex-row sm:justify-between sm:gap-6">
          <dt className="text-muted-foreground">Course</dt>
          <dd className="font-semibold break-words sm:text-right">{certificate.courseTitle}</dd>
        </div>
        <div className="flex flex-col gap-1 p-4 sm:flex-row sm:justify-between sm:gap-6">
          <dt className="text-muted-foreground">Issued by</dt>
          <dd className="font-semibold break-words sm:text-right">{certificate.issuer}</dd>
        </div>
        <div className="flex flex-col gap-1 p-4 sm:flex-row sm:justify-between sm:gap-6">
          <dt className="text-muted-foreground">Date</dt>
          <dd className="font-semibold sm:text-right">{formatDate(certificate.issuedAt)}</dd>
        </div>
        <div className="flex flex-col gap-1 p-4 sm:flex-row sm:justify-between sm:gap-6">
          <dt className="text-muted-foreground">Certificate code</dt>
          <dd className="font-mono font-semibold sm:text-right">{certificate.code}</dd>
        </div>
      </dl>
    </div>
  );
}
