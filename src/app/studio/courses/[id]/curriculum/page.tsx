import type { Metadata } from "next";
import { CurriculumTab } from "@/features/studio-courses";

export const metadata: Metadata = { title: "Curriculum" };

export default async function CourseCurriculumPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <CurriculumTab courseId={id} />;
}
