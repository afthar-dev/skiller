import type { Metadata } from "next";
import { ContentHides } from "@/features/admin-moderation";

export const metadata: Metadata = { title: "Content hides" };

export default function AdminContentPage() {
  return <ContentHides />;
}
