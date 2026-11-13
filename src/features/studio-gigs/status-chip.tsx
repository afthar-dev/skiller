import { cn } from "@/lib/utils";
import { statusOf } from "./helpers";
import type { GigStatus } from "./types";

const STYLE = {
  draft: "bg-secondary text-secondary-foreground",
  active: "bg-primary text-primary-foreground",
  paused: "border border-border bg-background text-foreground",
  hidden: "bg-error text-background",
  removed: "bg-muted text-muted-foreground line-through",
} as const;

/** The state of a gig as a short label. Never colour alone: the word is always there. */
export function StatusChip({ status }: { status: GigStatus }) {
  const view = statusOf(status);
  return <span className={cn("inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium", STYLE[view.key])}>{view.label}</span>;
}
