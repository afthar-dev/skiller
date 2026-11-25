"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeft, ListVideo } from "lucide-react";
import { useState, type ReactNode } from "react";
import { ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { isNoAccess } from "./access";
import { CurriculumNav } from "./curriculum-nav";
import { CourseThumb } from "@/features/catalog";
import { NoCourseAccess } from "./no-course-access";
import { useLearnCourse } from "./queries";

/**
 * The frame around a course's lessons. Phone: a slim top bar, the lesson full width and the outline in a bottom sheet. From 1024 px the
 * outline is a sidebar. There is no bottom nav here: the lesson has the whole screen.
 */
export function LearnShell({ slug, children }: { slug: string; children: ReactNode }) {
  const course = useLearnCourse(slug);
  const { lessonId } = useParams<{ lessonId?: string }>();
  const [open, setOpen] = useState(false);

  if (course.isPending) return <Loading label="Loading your course" />;
  // A failed refetch keeps the course on screen (the lesson in it may be playing); losing access is still shown.
  if (course.isError && (!course.data || isNoAccess(course.error))) {
    return (
      <div className="mx-auto w-full max-w-3xl px-4 py-6">
        {isNoAccess(course.error) ? <NoCourseAccess slug={slug} /> : <ErrorState error={course.error} onRetry={() => void course.refetch()} />}
      </div>
    );
  }
  if (!course.data) return <Loading label="Loading your course" />;
  const { course: info, sections } = course.data;
  const outline = <CurriculumNav slug={slug} course={course.data} currentId={lessonId} onNavigate={() => setOpen(false)} />;

  return (
    <div className="flex min-h-dvh flex-1 flex-col">
      <header className="sticky top-0 z-20 flex h-14 items-center gap-2 border-b border-border bg-background px-2 sm:px-4">
        <Button asChild variant="ghost" size="icon" className="size-11">
          <Link href="/learning" aria-label="Back to my learning">
            <ChevronLeft aria-hidden />
          </Link>
        </Button>
        <CourseThumb slug={info.slug} title={info.title} thumbnailUrl={info.thumbnailUrl} className="hidden h-9 w-16 shrink-0 rounded-md sm:block" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-bold">{info.title}</p>
          <p className="text-xs text-muted-foreground">{info.progressPct}% complete</p>
        </div>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild>
            <Button variant="outline" className="h-11 lg:hidden">
              <ListVideo aria-hidden />
              Lessons
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto pb-[env(safe-area-inset-bottom)]">
            <SheetHeader>
              <SheetTitle>{info.title}</SheetTitle>
              <SheetDescription>{sections.reduce((n, s) => n + s.lessons.length, 0)} lessons</SheetDescription>
            </SheetHeader>
            {outline}
          </SheetContent>
        </Sheet>
      </header>

      <div className="flex flex-1">
        <aside className="hidden w-80 shrink-0 overflow-y-auto border-r border-border py-4 lg:block" aria-label="Course outline">
          {outline}
        </aside>
        <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] lg:px-8 lg:py-10">{children}</main>
      </div>
    </div>
  );
}
