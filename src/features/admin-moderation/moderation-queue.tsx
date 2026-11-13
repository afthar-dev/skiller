"use client";

import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AdminPage, ConfirmDialog, DataTable, PermissionGate, StatusChip, formatDateTime, humanize, useUrlFilters, type Column } from "@/features/admin-kit";
import { REPORT_REASONS } from "@/features/reels";
import { CONTENT_KINDS, hideKindOf, useDecide, useModerationQueue, useSetHidden, type ContentKind, type Decision, type QueueItem, type TargetType } from "./queries";

export const TARGET_LABELS: Record<TargetType, string> = {
  REEL: "Reel",
  REEL_COMMENT: "Reel comment",
  COURSE_REVIEW: "Course review",
  COURSE_QA: "Course Q&A",
  GIG_MESSAGE: "Gig message",
  GIG: "Gig",
};

const reasonLabel = (reason: string): string => (REPORT_REASONS as Record<string, string>)[reason] ?? humanize(reason);

type Action = { kind: "decide"; decision: Decision; item: QueueItem } | { kind: "hide"; item: QueueItem; content: ContentKind; hidden: boolean };

const kindLabel = (kind: ContentKind) => (CONTENT_KINDS.find((k) => k.kind === kind)?.label ?? kind).toLowerCase();

function Preview({ item }: { item: QueueItem }) {
  return (
    <div className="flex min-w-0 max-w-xl flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip status={item.targetType} label={TARGET_LABELS[item.targetType]} tone="info" />
        {item.preview && <span className="text-xs text-muted-foreground">{humanize(item.preview.status)}</span>}
        {item.autoHidden && <StatusChip status="HIDDEN" label="Held back automatically" />}
      </div>
      {/* The preview is text a member wrote: shown as text, never as Markdown or HTML. */}
      {item.preview ? <p className="text-sm break-words whitespace-pre-line">{item.preview.text}</p> : <p className="text-sm text-muted-foreground">The content is gone.</p>}
      <span className="text-xs text-muted-foreground">
        ID {item.targetId}
        {item.targetType === "REEL" && (
          <>
            {" · "}
            <Link href={`/reels/${item.targetId}`} className="text-link underline-offset-4 hover:underline">
              Open reel
            </Link>
          </>
        )}
      </span>
    </div>
  );
}

/** `/admin/moderation`: one queue of reported items, oldest first, with what was reported and why. Uphold or dismiss with a note. */
export function ModerationQueue() {
  const url = useUrlFilters([] as const);
  const queue = useModerationQueue(url.cursor);
  const decide = useDecide();
  const hide = useSetHidden();
  const [action, setAction] = useState<Action | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const columns: Column<QueueItem>[] = [
    { id: "content", header: "Reported content", cell: (i) => <Preview item={i} /> },
    {
      id: "reports",
      header: "Reports",
      cell: (i) => (
        <div className="flex flex-col gap-1 text-sm">
          <span className="font-medium">
            {i.reportCount} {i.reportCount === 1 ? "report" : "reports"}
          </span>
          <ul className="text-xs text-muted-foreground">
            {Object.entries(i.reasons).map(([reason, n]) => (
              <li key={reason}>
                {reasonLabel(reason)}: {n}
              </li>
            ))}
          </ul>
          <span className="text-xs text-muted-foreground">First {formatDateTime(i.firstReportedAt)}</span>
        </div>
      ),
    },
    {
      id: "actions",
      header: "Decide",
      cell: (i) => {
        const name = `${TARGET_LABELS[i.targetType]} ${i.targetId}`;
        return (
          <div className="flex flex-wrap gap-2">
            <Button variant="destructive" size="sm" aria-label={`Uphold reports on ${name}`} onClick={() => setAction({ kind: "decide", decision: "uphold", item: i })}>
              Uphold
            </Button>
            <Button variant="outline" size="sm" aria-label={`Dismiss reports on ${name}`} onClick={() => setAction({ kind: "decide", decision: "dismiss", item: i })}>
              Dismiss
            </Button>
            {hideKindOf(i) && (
              <PermissionGate permission="course.review">
                <Button variant="outline" size="sm" aria-label={`${i.preview?.status === "HIDDEN" ? "Show again" : "Hide"} ${name}`} onClick={() => setAction({ kind: "hide", item: i, content: hideKindOf(i) as ContentKind, hidden: i.preview?.status !== "HIDDEN" })}>
                  {i.preview?.status === "HIDDEN" ? "Show again" : "Hide"}
                </Button>
              </PermissionGate>
            )}
            {i.targetType === "COURSE_QA" && !hideKindOf(i) && (
              <PermissionGate permission="course.review">
                <Button asChild variant="outline" size="sm">
                  <Link href={`/admin/content?id=${encodeURIComponent(i.targetId)}`}>Hide or show…</Link>
                </Button>
              </PermissionGate>
            )}
          </div>
        );
      },
    },
  ];

  return (
    <AdminPage title="Moderation" description="Reported content, oldest first. Upholding removes the content and gives its author a strike; dismissing brings back anything held back.">
      {notice && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      )}
      <DataTable
        label="Reported content"
        columns={columns}
        rowKey={(i) => `${i.targetType}:${i.targetId}`}
        query={queue}
        cursor={url.cursor}
        onCursor={url.setCursor}
        empty={{ title: "The queue is empty", hint: "Nothing is waiting for a decision." }}
      />

      {action?.kind === "decide" && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAction(null)}
          title={action.decision === "uphold" ? "Uphold these reports?" : "Dismiss these reports?"}
          description={
            action.decision === "uphold"
              ? "The content is removed and its author gets a strike. This cannot be undone here."
              : "The content stays up, anything the reports held back comes back, and no strike is given."
          }
          confirmLabel={action.decision === "uphold" ? "Uphold" : "Dismiss"}
          destructive={action.decision === "uphold"}
          reason={{ label: "Note", required: true, maxLength: 1000 }}
          onConfirm={async (note) => {
            await decide.mutateAsync({ item: action.item, decision: action.decision, note: note as string });
            setNotice(action.decision === "uphold" ? "Reports upheld." : "Reports dismissed.");
          }}
        />
      )}
      {action?.kind === "hide" && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAction(null)}
          title={`${action.hidden ? "Hide" : "Show"} this ${kindLabel(action.content)}${action.hidden ? "?" : " again?"}`}
          description={
            action.hidden
              ? `It leaves the course page${action.content === "review" ? " and the rating" : ""}, with no strike. The reports stay in the queue until you decide on them.`
              : "It comes back on the course page. The reports stay in the queue until you decide on them."
          }
          confirmLabel={`${action.hidden ? "Hide" : "Show"} ${kindLabel(action.content)}`}
          destructive={action.hidden}
          reason={{ label: "Reason", required: true, maxLength: 1000 }}
          onConfirm={async (reason) => {
            await hide.mutateAsync({ kind: action.content, id: action.item.targetId, hidden: action.hidden, reason: reason as string });
            setNotice(`${kindLabel(action.content).replace(/^./, (c) => c.toUpperCase())} ${action.hidden ? "hidden" : "shown again"}.`);
          }}
        />
      )}
    </AdminPage>
  );
}
