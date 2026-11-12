"use client";

import { useState, type ComponentProps, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { MarkdownIssue } from "./helpers";

export type SaveState = { status: "idle" | "saving" | "saved" | "error"; message?: string };
export const IDLE: SaveState = { status: "idle" };

/** "Saving", "Saved" or the reason it failed, beside the field it belongs to. Screen readers hear the change. */
export function SaveBadge({ state }: { state: SaveState | undefined }) {
  if (!state || state.status === "idle") return <span aria-hidden className="h-5" />;
  if (state.status === "error") {
    return (
      <span role="alert" className="text-sm text-error">
        Not saved. {state.message}
      </span>
    );
  }
  return (
    <span role="status" className="text-sm text-muted-foreground">
      {state.status === "saving" ? "Saving" : "Saved"}
    </span>
  );
}

/** Where the API found raw HTML or an unsafe link, one line each. */
export function MarkdownIssues({ issues }: { issues: MarkdownIssue[] }) {
  if (issues.length === 0) return null;
  return (
    <div role="alert" className="rounded-md border border-error/40 p-3 text-sm">
      <p className="font-medium text-error">This text has parts that are not allowed:</p>
      <ul className="mt-1 list-disc pl-5">
        {issues.map((issue, i) => (
          <li key={i}>
            Line {issue.line}: {issue.kind === "html" ? "raw HTML is not allowed" : "this link is not allowed"}, <code className="break-all">{issue.value}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A native select: reachable and usable on every phone. */
export function Select({ className, ...props }: ComponentProps<"select">) {
  return (
    <select
      className={cn(
        "h-11 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:h-9 md:text-sm dark:bg-input/30",
        className,
      )}
      {...props}
    />
  );
}

/** A destructive action that asks again in place before it runs. */
export function ConfirmButton({
  label,
  name,
  question,
  confirmLabel = "Delete",
  onConfirm,
  disabled,
  pending,
}: {
  /** What the button says. */
  label: string;
  /** What a screen reader hears: which thing it deletes. */
  name: string;
  question: ReactNode;
  confirmLabel?: string;
  onConfirm(): void;
  disabled?: boolean;
  pending?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <Button type="button" variant="outline" size="sm" aria-label={`${label} ${name}`} disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </Button>
    );
  }
  return (
    <div role="group" aria-label={`${label} ${name}`} className="flex flex-wrap items-center gap-2 rounded-md border border-error/40 p-2 text-sm">
      <span>{question}</span>
      <Button
        type="button"
        variant="destructive"
        size="sm"
        disabled={pending}
        onClick={() => {
          onConfirm();
          setAsking(false);
        }}
      >
        {confirmLabel}
      </Button>
      <Button type="button" variant="outline" size="sm" onClick={() => setAsking(false)}>
        Keep
      </Button>
    </div>
  );
}
