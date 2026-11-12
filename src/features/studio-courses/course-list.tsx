"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { formatPaise } from "@/lib/money/format";
import { CreateCourseDialog } from "./create-course-dialog";
import { StatusChip } from "./status-chip";
import { usePlan, useStudioCourses } from "./queries";

/** Studio home: every course with its state, and the way to start a new one. */
export function CourseList() {
  const courses = useStudioCourses();
  const plan = usePlan();
  const [creating, setCreating] = useState(false);
  const items = courses.data?.pages.flatMap((p) => p.items) ?? [];
  const slots = plan.data?.usage?.max_published_courses;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold">Your courses</h1>
          {slots && slots.limit !== null && slots.used !== null && (
            <p className="text-sm text-muted-foreground">
              {slots.used} of {slots.limit} published courses on your plan
            </p>
          )}
        </div>
        <Button type="button" className="h-11 md:h-9" onClick={() => setCreating(true)}>
          Create course
        </Button>
      </div>

      {courses.isPending ? (
        <Loading label="Loading your courses" />
      ) : courses.isError ? (
        <ErrorState error={courses.error} onRetry={() => void courses.refetch()} />
      ) : items.length === 0 ? (
        <Empty title="No courses yet" hint="Create a draft, add lessons, then send it for review." action={<Button onClick={() => setCreating(true)}>Create your first course</Button>} />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {items.map((course) => (
              <li key={course.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <Link href={`/studio/courses/${course.id}/details`} className="rounded-sm font-display text-lg font-bold break-words underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
                      {course.title}
                    </Link>
                    <p className="mt-1 text-sm text-muted-foreground">
                      {formatPaise(course.pricePaise, { free: true })}
                      {course.status === "PUBLISHED" && ` · ${course.enrolmentCount} learner${course.enrolmentCount === 1 ? "" : "s"}`}
                    </p>
                  </div>
                  <StatusChip course={course} />
                </div>
                {course.status === "DRAFT" && course.rejectionReason && (
                  <p className="mt-3 rounded-md border border-error/40 p-3 text-sm">
                    <span className="font-medium">Reason: </span>
                    {course.rejectionReason}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {courses.hasNextPage && (
            <Button type="button" variant="outline" className="self-center" disabled={courses.isFetchingNextPage} onClick={() => void courses.fetchNextPage()}>
              {courses.isFetchingNextPage ? "Loading" : "Load more"}
            </Button>
          )}
        </>
      )}

      <CreateCourseDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
