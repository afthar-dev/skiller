import { redirect } from "next/navigation";

export default async function CourseBuilderIndex({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/studio/courses/${id}/details`);
}
