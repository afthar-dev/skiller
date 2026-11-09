"use client";

import Link from "next/link";
import { Award } from "lucide-react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { CourseThumb } from "@/features/catalog";
import { useLearning } from "./queries";
import type { Enrolment } from "./types";

function Progress({ pct }: { pct: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Course progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-valuetext={`${pct}% complete`}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
    </div>
  );
}

function Item({ item }: { item: Enrolment }) {
  const done = item.completedAt !== null || item.progressPct >= 100;
  return (
    <li className="flex gap-3 p-4">
      <CourseThumb slug={item.courseSlug} title={item.courseTitle} thumbnailUrl={item.thumbnailUrl} className="size-16 shrink-0 rounded-lg sm:size-20" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <Link
          href={`/courses/${item.courseSlug}`}
          className="rounded-sm font-semibold break-words outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60"
        >
          {item.courseTitle}
        </Link>
        <Progress pct={item.progressPct} />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">{done ? "Completed" : `${item.progressPct}% complete`}</p>
          <Button asChild size="sm" className="h-10">
            <Link href={`/learn/${item.courseSlug}`}>{done ? "Review" : item.progressPct > 0 ? "Continue" : "Start"}</Link>
          </Button>
        </div>
      </div>
    </li>
  );
}

/**
 * My learning: the courses I am enrolled in, newest first, with progress from the API. Continue goes to /learn/<slug>, which opens the
 * first lesson not yet completed.
 */
export function LearningList() {
  const learning = useLearning();
  if (learning.isPending) return <Loading label="Loading your courses" />;
  if (learning.isError) return <ErrorState error={learning.error} onRetry={() => void learning.refetch()} />;
  const items = learning.data.pages.flatMap((p) => p.items);
  if (items.length === 0) {
    return (
      <Empty
        title="No courses yet"
        hint="Courses you buy or enrol in show up here."
        action={
          <Button asChild className="h-11">
            <Link href="/courses">Browse courses</Link>
          </Button>
        }
      />
    );
  }
  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-border rounded-lg border border-border">
        {items.map((item) => (
          <Item key={item.id} item={item} />
        ))}
      </ul>
      {learning.hasNextPage && (
        <Button variant="outline" className="h-11 self-center" disabled={learning.isFetchingNextPage} onClick={() => void learning.fetchNextPage()}>
          {learning.isFetchingNextPage ? "Loading" : "Load more"}
        </Button>
      )}
      <Link href="/settings/certificates" className="inline-flex items-center gap-2 self-start rounded-sm text-sm underline underline-offset-4">
        <Award aria-hidden className="size-4" />
        My certificates
      </Link>
    </div>
  );
}
