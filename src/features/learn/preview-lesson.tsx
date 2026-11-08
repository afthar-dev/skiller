"use client";

import Link from "next/link";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { LessonView } from "./lesson-view";

/** A free-preview lesson on the public course page. The API lets any signed-in learner open it; a visitor is asked to sign in first. */
export function PreviewLesson({ slug, lessonId }: { slug: string; lessonId: string }) {
  const { status } = useSession();
  if (status === "loading") return <Loading label="Loading the preview" />;
  if (status !== "signedIn") {
    const next = encodeURIComponent(`/courses/${slug}/preview/${lessonId}`);
    return (
      <div className="flex flex-col items-center gap-3 p-10 text-center">
        <h2 className="font-display text-lg font-bold">Sign in to watch this free preview</h2>
        <p className="text-sm text-muted-foreground">It is free; we only need to know who is watching.</p>
        <Button asChild className="h-11">
          <Link href={`/sign-in?next=${next}`}>Sign in</Link>
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <LessonView slug={slug} lessonId={lessonId} preview />
      <Button asChild variant="outline" className="h-11 self-start">
        <Link href={`/courses/${slug}`}>Back to the course</Link>
      </Button>
    </div>
  );
}
