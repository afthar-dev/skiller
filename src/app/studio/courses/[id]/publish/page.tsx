import type { Metadata } from "next";
import { PublishTab } from "@/features/studio-courses";

export const metadata: Metadata = { title: "Publish" };

export default async function CoursePublishPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PublishTab courseId={id} />;
}
