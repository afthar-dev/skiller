import { CheckCircle2, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

function waitText(seconds: number): string {
  if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
  const minutes = Math.ceil(seconds / 60);
  return `${minutes} minute${minutes === 1 ? "" : "s"}`;
}

/** The outcome of one attempt, as the API scored it: the score, the pass mark and whether it passed. */
export function QuizResult({
  scorePct,
  passPct,
  passed,
  waitSec,
  onRetry,
}: {
  scorePct: number;
  passPct: number;
  passed: boolean;
  /** Seconds until the API accepts another attempt; shown with the retry button. */
  waitSec?: number;
  onRetry?: () => void;
}) {
  return (
    <div role="status" className="flex flex-col items-start gap-3 rounded-xl border border-border p-4">
      <p className="inline-flex items-center gap-2 font-display text-lg font-bold">
        {passed ? (
          <CheckCircle2 aria-hidden className="size-5 text-green-700 dark:text-green-400" />
        ) : (
          <XCircle aria-hidden className="size-5 text-error" />
        )}
        {passed ? "You passed" : "Not passed yet"}
      </p>
      <p className="text-sm">
        Your score: <span className="font-semibold tabular-nums">{scorePct}%</span>. Pass mark: <span className="tabular-nums">{passPct}%</span>.
      </p>
      {!passed && onRetry && (
        <div className="flex flex-col items-start gap-2">
          {waitSec !== undefined && waitSec > 0 && <p className="text-sm text-muted-foreground">You can try again in about {waitText(waitSec)}.</p>}
          <Button className="h-11" onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
    </div>
  );
}
