"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { cn } from "@/lib/utils";
import { WithdrawButton } from "./course-actions";
import { isLocked } from "./helpers";
import { useStudioCourse } from "./queries";
import { StatusChip } from "./status-chip";

export const BUILDER_TABS = [
  { slug: "details", label: "Details" },
  { slug: "curriculum", label: "Curriculum" },
  { slug: "pricing", label: "Pricing" },
  { slug: "publish", label: "Publish" },
  { slug: "analytics", label: "Analytics" },
] as const;

const focusRing = "outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

/** Title, state and tabs of one course, with the notice that applies to its state. The tabs are pages, so each has its own address. */
export function BuilderShell({ courseId, children }: { courseId: string; children: ReactNode }) {
  const course = useStudioCourse(courseId);
  const pathname = usePathname() ?? "";

  if (course.isPending) return <Loading label="Loading the course" />;
  if (course.isError) return <ErrorState error={course.error} onRetry={() => void course.refetch()} />;
  if (!course.data) return <Empty title="Course not found" />;
  const c = course.data;
  const base = `/studio/courses/${c.id}`;

  return (
    <div className="flex flex-col gap-5">
      <header className="flex flex-col gap-2">
        <Link href="/studio" className={cn("w-fit rounded-sm text-sm text-muted-foreground underline-offset-4 hover:underline", focusRing)}>
          All courses
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-display text-2xl font-bold break-words">{c.title}</h1>
          <StatusChip course={c} />
        </div>
      </header>

      {isLocked(c) && (
        <div role="status" className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm">This course is in review, so it is read-only. Withdraw it to make changes; you can submit it again afterwards.</p>
          <WithdrawButton courseId={c.id} />
        </div>
      )}
      {c.status === "DRAFT" && c.rejectionReason && (
        <div role="status" className="rounded-lg border border-error/40 p-4 text-sm">
          <p className="font-medium">Rejected: this course was sent back.</p>
          <p className="mt-1">{c.rejectionReason}</p>
        </div>
      )}

      <nav aria-label="Course sections" className="-mx-1 overflow-x-auto">
        <ul className="flex gap-1 px-1">
          {BUILDER_TABS.map((tab) => {
            const href = `${base}/${tab.slug}`;
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <li key={tab.slug}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-11 items-center rounded-lg px-4 text-sm font-medium whitespace-nowrap transition-colors",
                    focusRing,
                    active ? "bg-foreground text-background" : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  )}
                >
                  {tab.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div>{children}</div>
    </div>
  );
}
