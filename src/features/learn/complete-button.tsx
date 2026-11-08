"use client";

import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { friendlyMessage } from "@/lib/api";
import { useCompleteLesson } from "./queries";
import type { LessonContent } from "./types";

/** Only articles and resources are completed by the learner: a video completes by watching and a quiz by passing it. */
export function canMarkComplete(lesson: Pick<LessonContent, "type" | "canTrackProgress">): boolean {
  return (lesson.type === "ARTICLE" || lesson.type === "RESOURCE") && lesson.canTrackProgress;
}

/** "Mark complete" for an article or resource lesson, or "Completed" once the API says so. Nothing for videos, quizzes and previews. */
export function CompleteButton({ lesson }: { lesson: LessonContent }) {
  const complete = useCompleteLesson(lesson.id, lesson.courseSlug);
  if (!canMarkComplete(lesson)) return null;
  if (lesson.progress.completed || complete.isSuccess) {
    return (
      <p className="inline-flex items-center gap-2 text-sm font-semibold text-green-700 dark:text-green-400">
        <CheckCircle2 aria-hidden className="size-4" />
        Completed
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-2">
      <Button className="h-11 self-start" disabled={complete.isPending} onClick={() => complete.mutate()}>
        {complete.isPending ? "Saving" : "Mark complete"}
      </Button>
      {complete.isError && (
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(complete.error)}
        </p>
      )}
    </div>
  );
}
