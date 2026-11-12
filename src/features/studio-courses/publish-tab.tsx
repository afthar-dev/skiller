"use client";

import Link from "next/link";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { ArchiveButton, WithdrawButton } from "./course-actions";
import { publishReasons, statusOf, studioErrorText } from "./helpers";
import { useCourseAction, usePlan, useStudioCourse } from "./queries";
import type { StudioCourse } from "./types";

export function PublishTab({ courseId }: { courseId: string }) {
  const course = useStudioCourse(courseId);
  if (course.isPending) return <Loading label="Loading the course" />;
  if (course.isError) return <ErrorState error={course.error} onRetry={() => void course.refetch()} />;
  if (!course.data) return <Empty title="Course not found" />;
  return <PublishPanel course={course.data} />;
}

const link = "rounded-sm text-link underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

/** How many published courses the plan allows, shown before the author tries to submit. Null while unknown or when the plan has no cap. */
function usePublishedSlots(course: StudioCourse) {
  const plan = usePlan();
  // An organization's courses count against the organization's plan, which this screen does not read; the API still enforces it.
  if (course.ownerType !== "USER") return null;
  const usage = plan.data?.usage?.max_published_courses;
  if (!usage || usage.limit === null || usage.used === null) return null;
  return { used: usage.used, limit: usage.limit, full: usage.used >= usage.limit };
}

function PublishPanel({ course }: { course: StudioCourse }) {
  const submit = useCourseAction(course.id, "submit");
  const slots = usePublishedSlots(course);
  const status = statusOf(course);
  const reasons = submit.isError ? publishReasons(submit.error) : null;

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <p>
        Status: <strong>{status.label}</strong>
      </p>

      {course.flaggedAt && (
        <p role="note" className="rounded-md border border-error/40 p-3 text-sm">
          A moderator flagged this course{course.flagReason ? `: ${course.flagReason}` : "."}
        </p>
      )}

      {status.key === "rejected" && (
        <div role="note" className="rounded-md border border-error/40 p-3 text-sm">
          <p className="font-medium">A moderator sent this course back.</p>
          <p className="mt-1">{course.rejectionReason}</p>
          <p className="mt-1 text-muted-foreground">Make the changes, then submit it again.</p>
        </div>
      )}

      {course.status === "DRAFT" && (
        <>
          {slots && (
            <div className="rounded-md border border-border p-3 text-sm">
              <p>
                Published courses on your plan: <strong>{slots.used}</strong> of <strong>{slots.limit}</strong>
              </p>
              {slots.full && (
                <p role="alert" className="mt-1 text-error">
                  Your plan has no free slot, so this course cannot go live yet.{" "}
                  <Link href="/settings/plan" className={link}>
                    See plans
                  </Link>
                </p>
              )}
            </div>
          )}
          <div className="flex flex-col items-start gap-3">
            <Button type="button" disabled={submit.isPending || Boolean(slots?.full)} onClick={() => submit.mutate()}>
              {submit.isPending ? "Submitting" : "Submit for review"}
            </Button>
            <p className="text-sm text-muted-foreground">A moderator reads every course before it goes live. You cannot edit it while it is in review, but you can withdraw it.</p>
          </div>
          {reasons && (
            <div role="alert" className="rounded-md border border-error/40 p-3 text-sm">
              <p className="font-medium text-error">This course is not ready yet. Fix these, then submit again:</p>
              <ul className="mt-2 flex flex-col gap-1">
                {reasons.map((r) => (
                  <li key={`${r.code}-${r.message}`} className="flex gap-2">
                    <span aria-hidden>[ ]</span>
                    <span>{r.message}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {submit.isError && !reasons && (
            <p role="alert" className="text-sm text-error">
              {studioErrorText(submit.error)}{" "}
              {submit.error instanceof ApiError && submit.error.code === "ENTITLEMENT_LIMIT_REACHED" && (
                <Link href="/settings/plan" className={link}>
                  See plans
                </Link>
              )}
            </p>
          )}
        </>
      )}

      {course.status === "IN_REVIEW" && (
        <div className="flex flex-col items-start gap-3">
          <p>A moderator is reviewing this course. Its content is locked until they decide.</p>
          <WithdrawButton courseId={course.id} variant="outline" />
        </div>
      )}

      {course.status === "PUBLISHED" && (
        <div className="flex flex-col items-start gap-3">
          <p>
            This course is live.{" "}
            <Link href={`/courses/${course.slug}`} className={link}>
              View the course page
            </Link>
          </p>
          <ArchiveButton courseId={course.id} title={course.title} />
        </div>
      )}

      {course.status === "ARCHIVED" && <p>This course is archived. It is not for sale; people who already have it keep their access.</p>}
    </div>
  );
}
