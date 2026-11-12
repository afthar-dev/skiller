import type { Metadata } from "next";
import { ReelEditor } from "@/features/studio-reels";

export const metadata: Metadata = { title: "Edit reel" };

export default async function EditReelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReelEditor id={id} />;
}
