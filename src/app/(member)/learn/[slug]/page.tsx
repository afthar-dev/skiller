import { ResumeCourse } from "@/features/learn";

export default async function LearnCoursePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <ResumeCourse slug={slug} />;
}
