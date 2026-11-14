import type { Metadata } from "next";
import { getCourse } from "@/features/catalog/server";
import { PreviewLesson } from "@/features/learn";
import { missingMetadata, pageMetadata } from "@/lib/seo/site";

// A preview is a view of one lesson, not a page to find through search: the course page is the one to index.
export async function generateMetadata({ params }: { params: Promise<{ slug: string; lessonId: string }> }): Promise<Metadata> {
  const { slug, lessonId } = await params;
  const course = await getCourse(slug);
  if (!course) return missingMetadata("Course not found");
  return pageMetadata({
    title: `Free preview: ${course.title}`,
    description: `Watch a free lesson from ${course.title} on Skiller before you enrol.`,
    path: `/courses/${course.slug}/preview/${encodeURIComponent(lessonId)}`,
    noindex: true,
  });
}

export default async function PreviewPage({ params }: { params: Promise<{ slug: string; lessonId: string }> }) {
  const { slug, lessonId } = await params;
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:py-10">
      <PreviewLesson slug={slug} lessonId={lessonId} />
    </div>
  );
}
