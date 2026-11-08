import Link from "next/link";
import { FileText, HelpCircle, Lock, Paperclip, PlayCircle } from "lucide-react";
import type { ReactNode } from "react";
import { formatDuration, type Curriculum, type CurriculumLesson } from "./types";

const ICONS: Record<CurriculumLesson["type"], ReactNode> = {
  VIDEO: <PlayCircle aria-hidden className="size-4" />,
  ARTICLE: <FileText aria-hidden className="size-4" />,
  QUIZ: <HelpCircle aria-hidden className="size-4" />,
  RESOURCE: <Paperclip aria-hidden className="size-4" />,
};
const TYPE_LABELS: Record<CurriculumLesson["type"], string> = { VIDEO: "Video", ARTICLE: "Article", QUIZ: "Quiz", RESOURCE: "Resource" };

function Lesson({ slug, lesson }: { slug: string; lesson: CurriculumLesson }) {
  const meta = (
    <>
      <span className="text-muted-foreground">{ICONS[lesson.type]}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{lesson.title}</span>
        <span className="block text-xs text-muted-foreground">
          {TYPE_LABELS[lesson.type]}
          {lesson.durationSec ? ` · ${formatDuration(lesson.durationSec)}` : ""}
        </span>
      </span>
    </>
  );
  return (
    <li className="border-t border-border first:border-t-0">
      {lesson.isFreePreview ? (
        <Link
          href={`/courses/${slug}/preview/${lesson.id}`}
          className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60 focus-visible:ring-inset"
        >
          {meta}
          <span className="shrink-0 rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">Free preview</span>
        </Link>
      ) : (
        <div className="flex min-h-12 items-center gap-3 px-4 py-2 text-sm">
          {meta}
          <span className="inline-flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
            <Lock aria-hidden className="size-3.5" />
            <span>Locked</span>
          </span>
        </div>
      )}
    </li>
  );
}

export function CurriculumList({ slug, curriculum }: { slug: string; curriculum: Curriculum }) {
  const { sections, totals } = curriculum;
  return (
    <div>
      <p className="text-sm text-muted-foreground">
        {totals.sections} {totals.sections === 1 ? "section" : "sections"} · {totals.lessons} {totals.lessons === 1 ? "lesson" : "lessons"}
        {totals.durationSec > 0 ? ` · ${formatDuration(totals.durationSec)}` : ""}
      </p>
      <div className="mt-3 space-y-3">
        {sections.map((section) => (
          <section key={section.id} className="overflow-hidden rounded-xl border border-border">
            <div className="flex items-baseline justify-between gap-3 bg-muted px-4 py-3">
              <h3 className="font-display text-sm font-bold">{section.title}</h3>
              {section.durationSec > 0 && <span className="shrink-0 text-xs text-muted-foreground">{formatDuration(section.durationSec)}</span>}
            </div>
            <ul>
              {section.lessons.map((lesson) => (
                <Lesson key={lesson.id} slug={slug} lesson={lesson} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
