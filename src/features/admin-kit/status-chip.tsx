import { cn } from "@/lib/utils";

export type Tone = "good" | "warn" | "bad" | "info" | "neutral";

const STYLE: Record<Tone, string> = {
  good: "bg-primary text-primary-foreground",
  warn: "border border-foreground bg-background text-foreground",
  bad: "bg-error text-background",
  info: "bg-muted text-foreground",
  neutral: "bg-secondary text-secondary-foreground",
};

const GOOD = ["ACTIVE", "PUBLISHED", "APPROVED", "PROCESSED", "PAID", "SENT", "LIVE", "ON"];
const WARN = ["REQUESTED", "PENDING", "IN_REVIEW", "MANUAL_REVIEW", "PROCESSING", "PAUSED", "SENDING", "SCHEDULED", "FLAGGED"];
const BAD = ["SUSPENDED", "REJECTED", "FAILED", "DEAD", "DELETED", "REVERSED", "CANCELLED", "HIDDEN", "OFF"];

/** The tone an API status word gets by default. Unknown words are neutral, never guessed. */
export function toneOf(status: string): Tone {
  const key = status.toUpperCase();
  if (GOOD.includes(key)) return "good";
  if (WARN.includes(key)) return "warn";
  if (BAD.includes(key)) return "bad";
  return "neutral";
}

/** "IN_REVIEW" becomes "In review". */
export const humanize = (status: string): string => {
  const words = status.replace(/[_-]+/g, " ").trim().toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** A state as a short label with a tone. The label is always text, so the colour is never the only signal. */
export function StatusChip({ status, label, tone }: { status: string; label?: string; tone?: Tone }) {
  return <span className={cn("inline-flex w-fit items-center rounded-full px-2.5 py-0.5 text-xs font-medium", STYLE[tone ?? toneOf(status)])}>{label ?? humanize(status)}</span>;
}
