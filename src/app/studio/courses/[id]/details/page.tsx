import type { Metadata } from "next";
import { DetailsTab } from "@/features/studio-courses";

export const metadata: Metadata = { title: "Details" };

export default async function CourseDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <DetailsTab courseId={id} />;
}
