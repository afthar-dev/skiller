"use client";

import Link from "next/link";
import { Award } from "lucide-react";
import { useState } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { ApiError, friendlyMessage } from "@/lib/api";
import { NameDialog } from "./name-dialog";
import { fetchCertificateUrl, useCertificates, type Certificate } from "./queries";

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : when.format(d);
};

/** Opens a signed URL in a new tab; if the browser blocks the pop-up, goes there in this tab. */
function openDocument(url: string) {
  if (!window.open(url, "_blank", "noopener")) window.location.assign(url);
}

const STATUS: Record<Certificate["status"], string> = { VALID: "Valid", REVOKED: "Revoked", PENDING_NAME: "Needs your name" };

/** One certificate: the course, who issued it, and what can be done with it in its state. */
export function CertificateCard({ certificate }: { certificate: Certificate }) {
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function download() {
    setProblem(null);
    setBusy(true);
    try {
      openDocument(await fetchCertificateUrl(certificate.code));
    } catch (e) {
      setProblem(e instanceof ApiError && e.status === 409 ? "It is still being prepared. Try again in a minute." : friendlyMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="flex flex-col gap-3 p-4">
      <div className="flex items-start gap-3">
        <Award aria-hidden className="mt-0.5 size-6 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold break-words">{certificate.courseTitle}</p>
          <p className="text-sm text-muted-foreground">
            {certificate.issuer} · {day(certificate.issuedAt)}
          </p>
          {certificate.learnerName && <p className="text-sm">Issued to {certificate.learnerName}</p>}
        </div>
        <p className={`shrink-0 text-sm font-semibold ${certificate.status === "REVOKED" ? "text-error" : ""}`}>{STATUS[certificate.status]}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {certificate.status === "PENDING_NAME" && <Button onClick={() => setNaming(true)}>Add your name</Button>}
        {certificate.status === "VALID" && (
          <>
            <Button variant="outline" disabled={busy} onClick={() => void download()}>
              {busy ? "Preparing" : "Download PDF"}
            </Button>
            <Button asChild variant="ghost">
              <Link href={`/certificates/${certificate.code}`}>Public page</Link>
            </Button>
          </>
        )}
        {certificate.status === "REVOKED" && (
          <Button asChild variant="ghost">
            <Link href={`/certificates/${certificate.code}`}>See status</Link>
          </Button>
        )}
      </div>
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      {naming && <NameDialog certificate={certificate} open onOpenChange={setNaming} />}
    </li>
  );
}

/** My certificates, newest first. */
export function CertificateList() {
  const certificates = useCertificates();
  if (certificates.isPending) return <Loading label="Loading your certificates" />;
  if (certificates.isError) return <ErrorState error={certificates.error} onRetry={() => void certificates.refetch()} />;
  const items = certificates.data.pages.flatMap((p) => p.items);
  if (items.length === 0) {
    return <Empty title="No certificates yet" hint="Finish a course and its certificate shows up here." action={<Button asChild className="h-11"><Link href="/learning">My learning</Link></Button>} />;
  }
  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-border rounded-lg border border-border">
        {items.map((c) => (
          <CertificateCard key={c.id} certificate={c} />
        ))}
      </ul>
      {certificates.hasNextPage && (
        <Button variant="outline" className="h-11 self-center" disabled={certificates.isFetchingNextPage} onClick={() => void certificates.fetchNextPage()}>
          {certificates.isFetchingNextPage ? "Loading" : "Load more"}
        </Button>
      )}
    </div>
  );
}
