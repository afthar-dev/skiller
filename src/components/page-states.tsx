import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { friendlyMessage } from "@/lib/api";

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center justify-center gap-3 p-8 text-muted-foreground">
      <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />
      <span>{label}</span>
    </div>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 p-10 text-center">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

function requestIdOf(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "requestId" in error) {
    const id = (error as { requestId?: unknown }).requestId;
    if (typeof id === "string" && id) return id;
  }
  return undefined;
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const requestId = requestIdOf(error);
  const message = friendlyMessage(error);
  return (
    <div role="alert" className="flex flex-col items-center gap-2 p-10 text-center">
      <h2 className="font-display text-lg font-bold">Something went wrong</h2>
      <p className="text-sm text-muted-foreground">{message}</p>
      {requestId && !message.includes(requestId) && <p className="text-xs text-muted-foreground">Reference: {requestId}</p>}
      {onRetry && (
        <Button className="mt-2" variant="outline" onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}

export function NoAccess({
  title = "You don't have access",
  hint = "Ask an admin if you think this is a mistake.",
  action,
}: {
  title?: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center gap-2 p-10 text-center">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      <p className="text-sm text-muted-foreground">{hint}</p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
