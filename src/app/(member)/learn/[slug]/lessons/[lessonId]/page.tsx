import { LessonView } from "@/features/learn";

export default async function LessonPage({ params }: { params: Promise<{ slug: string; lessonId: string }> }) {
  const { slug, lessonId } = await params;
  return <LessonView slug={slug} lessonId={lessonId} />;
}
