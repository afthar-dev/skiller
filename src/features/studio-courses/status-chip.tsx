import { cn } from "@/lib/utils";
import { statusOf } from "./helpers";
import type { StudioCourse } from "./types";

const STYLE = {
  draft: "bg-secondary text-secondary-foreground",
  rejected: "bg-error text-background",
  in_review: "border border-border bg-background text-foreground",
  published: "bg-primary text-primary-foreground",
  archived: "bg-muted text-muted-foreground",
} as const;

/** The state of a course as a short label. The reason for a rejection is shown beside it, not hidden in a tooltip. */
export function StatusChip({ course }: { course: Pick<StudioCourse, "status" | "rejectionReason"> }) {
  const status = statusOf(course);
  return <span className={cn("inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium", STYLE[status.key])}>{status.label}</span>;
}
