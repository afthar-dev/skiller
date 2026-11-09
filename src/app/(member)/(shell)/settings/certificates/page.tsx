import type { Metadata } from "next";
import { CertificateList } from "@/features/certificates";

export const metadata: Metadata = { title: "Certificates" };

export default function CertificatesPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Certificates</h1>
      <p className="text-sm text-muted-foreground">Certificates you earned by finishing a course. Anyone with the link can check one is real.</p>
      <CertificateList />
    </div>
  );
}
