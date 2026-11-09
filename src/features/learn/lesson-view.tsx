"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { useRef } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { isNoAccess } from "./access";
import { ArticleLesson } from "./article-lesson";
import { NoCourseAccess } from "./no-course-access";
import { nextLesson, previousLesson } from "./next-lesson";
import { useLearnCourse, useLesson, useRefreshProgress } from "./queries";
import { QaThread } from "./qa-thread";
import { QuizView } from "./quiz-view";
import { ResourceLesson } from "./resource-lesson";
import type { LessonContent, LessonRef } from "./types";
import { VideoPlayer, resumePosition } from "./video-player";

function Body({ lesson, track }: { lesson: LessonContent; track: boolean }) {
  const refresh = useRefreshProgress(lesson.courseSlug);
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
 * lesson opened from the course page) there is no course outline and nothing is tracked.
 */
export function LessonView({ slug, lessonId, preview = false }: { slug: string; lessonId: string; preview?: boolean }) {
  const lesson = useLesson(lessonId);
  const course = useLearnCourse(slug);

  if (lesson.isPending) return <Loading label="Loading the lesson" />;
  if (lesson.isError) {
    return isNoAccess(lesson.error) ? <NoCourseAccess slug={slug} /> : <ErrorState error={lesson.error} onRetry={() => void lesson.refetch()} />;
  }
  const content = lesson.data;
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
