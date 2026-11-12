import { cn } from "@/lib/utils";
import { statusOf } from "./status";
import type { StudioReel } from "./types";

const STYLE = {
  processing: "border border-border bg-background text-foreground",
  published: "bg-primary text-primary-foreground",
  held: "bg-secondary text-secondary-foreground",
  failed: "bg-error text-background",
  hidden: "bg-muted text-muted-foreground",
  removed: "bg-muted text-muted-foreground",
  deleted: "bg-muted text-muted-foreground",
} as const;

export function ReelStatusChip({ reel }: { reel: Pick<StudioReel, "status" | "failureReason"> }) {
  const status = statusOf(reel);
  return <span className={cn("inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium", STYLE[status.key])}>{status.label}</span>;
}
