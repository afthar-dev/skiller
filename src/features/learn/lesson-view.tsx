"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { isNoAccess } from "./access";
import { ArticleLesson } from "./article-lesson";
import { NoCourseAccess } from "./no-course-access";
import { nextLesson, previousLesson } from "./next-lesson";
import { learnKeys, useLearnCourse, useLesson, useRefreshProgress } from "./queries";
import { QaThread } from "./qa-thread";
import { SignInPrompt } from "./sign-in-prompt";
import { QuizView } from "./quiz-view";
import { ResourceLesson } from "./resource-lesson";
import type { LessonContent, LessonRef, ProgressResult } from "./types";
import { VideoPlayer, resumePosition } from "./video-player";

function rememberProgress(queryClient: QueryClient, lessonId: string, result: ProgressResult) {
  queryClient.setQueryData<LessonContent>(learnKeys.lesson(lessonId), (cached) =>
    cached ? { ...cached, progress: { ...cached.progress, positionSec: result.positionSec, completed: cached.progress.completed || result.completed } } : cached,
  );
}

function Body({ lesson, track }: { lesson: LessonContent; track: boolean }) {
  const refresh = useRefreshProgress(lesson.courseSlug);
  const queryClient = useQueryClient();
  const reported = useRef(lesson.progress.completed);
  switch (lesson.type) {
    case "VIDEO":
      return lesson.videoAssetId ? (
        <VideoPlayer
          key={lesson.id}
          lessonId={lesson.id}
          assetId={lesson.videoAssetId}
          startAt={resumePosition(lesson.progress.positionSec, lesson.durationSec, lesson.progress.completed)}
          track={track}
          onProgress={(result) => {
            // Keep the cached lesson current, so coming back to it (previous / next lesson) resumes where the last heartbeat left off.
            rememberProgress(queryClient, lesson.id, result);
            // The API completes a video at 90% watched; the lists change once, when it does.
            if (result.completed && !reported.current) {
              reported.current = true;
              refresh();
            }
          }}
        />
      ) : (
        <Empty title="No video yet" hint="The author has not added the video to this lesson." />
      );
    case "ARTICLE":
      return <ArticleLesson lesson={lesson} />;
    case "RESOURCE":
      return <ResourceLesson lesson={lesson} />;
    case "QUIZ":
      return lesson.quizId ? (
        <QuizView key={lesson.quizId} quizId={lesson.quizId} lessonId={lesson.id} slug={lesson.courseSlug} />
      ) : (
        <Empty title="No quiz yet" hint="This quiz has no questions yet." />
      );
  }
}

function StepLink({ slug, lesson, direction }: { slug: string; lesson: LessonRef | null; direction: "previous" | "next" }) {
  if (!lesson) return <span />;
  const next = direction === "next";
  return (
    <Button asChild variant={next ? "default" : "outline"} className="h-11 min-w-0">
      <Link href={`/learn/${slug}/lessons/${lesson.id}`} aria-label={`${next ? "Next" : "Previous"} lesson: ${lesson.title}`}>
        {!next && <ArrowLeft aria-hidden />}
        <span className="truncate">{next ? "Next lesson" : "Previous"}</span>
        {next && <ArrowRight aria-hidden />}
      </Link>
    </Button>
  );
}

/**
 * One lesson: its content by type, and the way on to the previous and next lessons of the course. With `preview` (a free-preview
 * lesson opened from the course page) there is no course outline and nothing is tracked. `visitor` is a person with no session.
 */
export function LessonView({ slug, lessonId, preview = false, visitor = false }: { slug: string; lessonId: string; preview?: boolean; visitor?: boolean }) {
  const lesson = useLesson(lessonId);
  // A preview has no course outline (and a visitor has no right to one).
  const course = useLearnCourse(slug, { enabled: !preview });

  if (lesson.isPending) return <Loading label="Loading the lesson" />;
  // A failed refetch of a lesson already on screen keeps it (and its playing video); only a lesson never loaded shows the error.
  if (lesson.isError && !lesson.data) {
    // A visitor (no session) who opened a lesson that is not a free preview: the API says 401 or 403, and either way the answer is to sign in.
    if (lesson.error instanceof ApiError && (lesson.error.status === 401 || (visitor && lesson.error.status === 403))) {
      return <SignInPrompt next={preview ? `/courses/${slug}/preview/${lessonId}` : `/learn/${slug}/lessons/${lessonId}`} />;
    }
    return isNoAccess(lesson.error) ? <NoCourseAccess slug={slug} /> : <ErrorState error={lesson.error} onRetry={() => void lesson.refetch()} />;
  }
  const content = lesson.data;
  if (!content) return <Loading label="Loading the lesson" />;
  const tree = !preview && course.data ? course.data : null;
  const prev = tree ? previousLesson(tree, content.id) : null;
  const next = tree ? nextLesson(tree, content.id) : null;

  return (
    <article className="flex flex-col gap-6">
      <h1 className="font-display text-2xl leading-tight font-bold text-balance">{content.title}</h1>
      <Body key={content.id} lesson={content} track={!preview && content.canTrackProgress} />
      {tree && (
        <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
          <StepLink slug={slug} lesson={prev} direction="previous" />
          {next ? (
            <StepLink slug={slug} lesson={next} direction="next" />
          ) : (
            <Button asChild variant="outline" className="h-11">
              <Link href="/learning">Back to my learning</Link>
            </Button>
          )}
        </div>
      )}
      {!preview && content.access !== "PREVIEW" && <QaThread lessonId={content.id} />}
    </article>
  );
}
