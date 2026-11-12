"use client";

import Link from "next/link";
import { ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";
import { LessonView } from "./lesson-view";

/**
 * A free-preview lesson on the public course page. Anyone can open it, signed in or not: the API answers a visitor without a token
 * (and never a lesson that is not a preview: for a visitor LessonView turns that refusal into an invitation to sign in). The wait for the session is short
 * and only keeps a signed-in learner's token on the first call, so an expired one is refreshed instead of being sent as a bad one.
 */
export function PreviewLesson({ slug, lessonId }: { slug: string; lessonId: string }) {
  const { status, error, retry } = useSession();
  if (status === "loading" && error) return <ErrorState error={error} onRetry={() => void retry()} />;
  if (status === "loading") return <Loading label="Loading the preview" />;
  return (
    <div className="flex flex-col gap-4">
      <LessonView slug={slug} lessonId={lessonId} preview visitor={status === "signedOut"} />
      <Button asChild variant="outline" className="h-11 self-start">
        <Link href={`/courses/${slug}`}>Back to the course</Link>
      </Button>
    </div>
  );
}
