import Link from "next/link";
import { CheckCircle2, Circle, FileText, HelpCircle, Paperclip, PlayCircle } from "lucide-react";
import type { ReactNode } from "react";
import { formatDuration } from "@/features/catalog";
import type { LearnCourse, LessonType } from "./types";

const ICONS: Record<LessonType, ReactNode> = {
  VIDEO: <PlayCircle aria-hidden className="size-4" />,
  ARTICLE: <FileText aria-hidden className="size-4" />,
  QUIZ: <HelpCircle aria-hidden className="size-4" />,
  RESOURCE: <Paperclip aria-hidden className="size-4" />,
};
const TYPE_LABELS: Record<LessonType, string> = { VIDEO: "Video", ARTICLE: "Article", QUIZ: "Quiz", RESOURCE: "Resource" };

/** The course outline for learners: every lesson with its type, length and whether it is done. The open lesson is marked. */
export function CurriculumNav({
  slug,
  course,
  currentId,
  onNavigate,
}: {
  slug: string;
  course: LearnCourse;
  currentId?: string;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Course lessons" className="flex flex-col gap-4">
      {course.sections.map((section) => (
        <section key={section.id} aria-labelledby={`sec-${section.id}`}>
          <h3 id={`sec-${section.id}`} className="px-4 pb-1 font-display text-sm font-bold">
            {section.title}
          </h3>
          <ul>
            {section.lessons.map((lesson) => {
              const current = lesson.id === currentId;
              return (
                <li key={lesson.id}>
                  <Link
                    href={`/learn/${slug}/lessons/${lesson.id}`}
                    aria-current={current ? "page" : undefined}
                    onClick={onNavigate}
                    className={`flex min-h-12 items-center gap-3 px-4 py-2 text-sm outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:ring-inset ${current ? "bg-muted font-semibold" : ""}`}
                  >
                    {lesson.completed ? (
                      <CheckCircle2 aria-hidden className="size-4 shrink-0 text-green-700 dark:text-green-400" />
                    ) : (
                      <Circle aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate">{lesson.title}</span>
                      <span className="flex items-center gap-1 text-xs font-normal text-muted-foreground">
                        {ICONS[lesson.type]}
                        {TYPE_LABELS[lesson.type]}
                        {lesson.durationSec ? ` · ${formatDuration(lesson.durationSec)}` : ""}
                        {lesson.completed && <span className="sr-only"> · completed</span>}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </nav>
  );
}
