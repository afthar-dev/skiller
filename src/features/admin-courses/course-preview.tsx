"use client";

import { useState, type ReactNode } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { AdminError, ConfirmDialog, PermissionGate, StatusChip, formatDateTime, humanize, isForbidden } from "@/features/admin-kit";
import { LessonView } from "@/features/learn";
import { formatPaise } from "@/lib/money/format";
import { useCoursePreview, useCourseAction, type CourseAction, type ReviewCourse } from "./queries";

const TYPE_LABEL = { VIDEO: "Video", ARTICLE: "Article", QUIZ: "Quiz", RESOURCE: "Resource" } as const;

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="text-sm break-words">{children}</dd>
  </div>
);

/**
 * A course as the moderator sees it, read only: what the author wrote (as text), the outline, and each lesson in the learner player with
 * nothing tracked. `queued` is the course's row from the review queue when it came from there; a course opened by its slug has only what
 * the outline carries.
 */
export function CoursePreview({ slug, queued, lessonId, onLesson, onClose, onDecided }: { slug: string; queued?: ReviewCourse; lessonId: string; onLesson: (id: string) => void; onClose: () => void; onDecided: (message: string, leavesQueue: boolean) => void }) {
  const preview = useCoursePreview(slug);
  const act = useCourseAction();
  const [pending, setPending] = useState<CourseAction | null>(null);

  if (preview.isPending) return <Loading label="Loading the course" />;
  if (preview.isError) {
    if (isForbidden(preview.error) || (preview.error as { status?: number }).status === 404) {
      return (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <p role="alert">No course found for “{slug}”, or it is not open for review (drafts are private).</p>
          <Button variant="outline" className="self-start" onClick={onClose}>
            Close
          </Button>
        </div>
      );
    }
    return <AdminError error={preview.error} onRetry={() => void preview.refetch()} />;
  }

  const { course, sections } = preview.data;
  const lessons = sections.flatMap((s) => s.lessons);
  const current = lessons.find((l) => l.id === lessonId) ?? null;
  const inReview = course.status === "IN_REVIEW";
  const published = course.status === "PUBLISHED";
  // The API says whether a moderator hid the course, so only the action that can work is offered.
  const flagged = course.flagged;

  const run = (action: CourseAction, message: string, leavesQueue: boolean) => async (reason: string | undefined) => {
    await act.mutateAsync({ id: course.id, action, ...(reason ? { reason } : {}) });
    onDecided(message, leavesQueue);
  };

  return (
    <section aria-label={`Preview of ${course.title}`} className="flex flex-col gap-4 rounded-xl border border-border p-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-display text-xl font-bold break-words">{course.title}</h2>
          <div className="flex items-center gap-2">
            <StatusChip status={course.status} />
            {flagged && <StatusChip status="FLAGGED" label="Flagged" />}
            <span className="text-xs text-muted-foreground">/{course.slug}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <PermissionGate permission="course.review">
            {inReview && (
              <>
                <Button onClick={() => setPending("approve")}>Approve</Button>
                <Button variant="destructive" onClick={() => setPending("reject")}>
                  Reject
                </Button>
              </>
            )}
            {published && !flagged && (
              <Button variant="destructive" onClick={() => setPending("flag")}>
                Flag
              </Button>
            )}
            {flagged && (
              <Button variant="outline" onClick={() => setPending("unflag")}>
                Unflag
              </Button>
            )}
          </PermissionGate>
          <Button variant="ghost" onClick={onClose}>
            Close
          </Button>
        </div>
      </header>
      {published && !flagged && <p className="text-sm text-muted-foreground">Flag takes the course off the catalog (learners who own it keep access).</p>}
      {flagged && <p className="text-sm text-muted-foreground">This course is flagged and off the catalog (learners who own it keep access). Unflag puts it back.</p>}

      {queued && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Fact label="Price">{formatPaise(queued.pricePaise, { free: true })}</Fact>
          <Fact label="Level">{humanize(queued.level)}</Fact>
          <Fact label="Language">{queued.language}</Fact>
          <Fact label="Submitted">{formatDateTime(queued.submittedAt)}</Fact>
          <Fact label="Author">
            {humanize(queued.ownerType)} {queued.ownerId}
          </Fact>
          <Fact label="Tags">{queued.tags.length ? queued.tags.join(", ") : "—"}</Fact>
          {queued.subtitle && <Fact label="Subtitle">{queued.subtitle}</Fact>}
        </dl>
      )}
      {queued && <p className="text-sm break-words whitespace-pre-line">{queued.description}</p>}

      <div className="grid gap-4 lg:grid-cols-[18rem_1fr]">
        <nav aria-label="Course outline" className="flex flex-col gap-3">
          {sections.length === 0 && <p className="text-sm text-muted-foreground">No lessons yet.</p>}
          {sections.map((s) => (
            <div key={s.id} className="flex flex-col gap-1">
              <h3 className="text-sm font-bold">{s.title}</h3>
              <ul>
                {s.lessons.map((l) => (
                  <li key={l.id}>
                    <button
                      type="button"
                      aria-current={l.id === lessonId ? "true" : undefined}
                      onClick={() => onLesson(l.id)}
                      className={`flex min-h-11 w-full flex-col items-start rounded-md px-2 py-1 text-left text-sm outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/60 ${l.id === lessonId ? "bg-muted font-semibold" : ""}`}
                    >
                      <span>{l.title}</span>
                      <span className="text-xs font-normal text-muted-foreground">{TYPE_LABEL[l.type]}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
        <div className="min-w-0">
          {current ? <LessonView key={current.id} slug={course.slug} lessonId={current.id} preview /> : <p className="text-sm text-muted-foreground">Pick a lesson to read it as a learner would.</p>}
        </div>
      </div>

      {pending === "approve" && (
        <ConfirmDialog open onOpenChange={(o) => !o && setPending(null)} title="Approve this course?" description="It is published at once and its authors are told." confirmLabel="Approve" onConfirm={run("approve", "Course approved.", true)} />
      )}
      {pending === "reject" && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title="Send this course back?"
          description="It returns to draft and the author sees your reason."
          confirmLabel="Reject"
          destructive
          reason={{ label: "Reason", required: true, maxLength: 1000 }}
          onConfirm={run("reject", "Course sent back to the author.", true)}
        />
      )}
      {pending === "flag" && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title="Flag this course?"
          description="It leaves the catalog. Learners who already own it keep access."
          confirmLabel="Flag"
          destructive
          reason={{ label: "Reason", required: true, maxLength: 1000 }}
          onConfirm={run("flag", "Course flagged.", false)}
        />
      )}
      {pending === "unflag" && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setPending(null)}
          title="Put this course back on the catalog?"
          description="It goes back on the catalog."
          confirmLabel="Unflag"
          reason={{ label: "Reason", required: true, maxLength: 1000 }}
          onConfirm={run("unflag", "Course is back on the catalog.", false)}
        />
      )}
    </section>
  );
}
