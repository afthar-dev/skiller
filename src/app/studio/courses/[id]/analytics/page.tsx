import type { Metadata } from "next";
import { AnalyticsView } from "@/features/studio-analytics";

export const metadata: Metadata = { title: "Analytics" };

export default async function CourseAnalyticsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AnalyticsView courseId={id} />;
}
