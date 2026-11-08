import type { Metadata } from "next";
import { PreviewLesson } from "@/features/learn";

// A preview is a view of one lesson, not a page to find through search: the course page is the one to index.
export const metadata: Metadata = { title: "Free preview", robots: { index: false } };

export default async function PreviewPage({ params }: { params: Promise<{ slug: string; lessonId: string }> }) {
  const { slug, lessonId } = await params;
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-6 sm:px-6 lg:py-10">
      <PreviewLesson slug={slug} lessonId={lessonId} />
    </div>
  );
}
