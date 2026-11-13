import type { Metadata } from "next";
import { GigBuilder } from "@/features/studio-gigs";

export const metadata: Metadata = { title: "Edit gig" };

export default async function StudioGigPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <GigBuilder gigId={id} />;
}
