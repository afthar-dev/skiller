"use client";

import Link from "next/link";
import { useState } from "react";
import { Empty, ErrorState, Loading, NoAccess } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { ApiError, friendlyMessage } from "@/lib/api";
import { useRelationList, useRemoveRelation, type RelationKind } from "./queries";

const COPY = {
  blocks: { empty: "No blocked members", hint: "People you block cannot follow or comment on you.", action: "Unblock", loading: "Loading blocked members" },
  mutes: { empty: "No muted creators", hint: "Muted creators' reels stay out of your feeds and search.", action: "Unmute", loading: "Loading muted creators" },
} as const;

const since = new Intl.DateTimeFormat("en", { dateStyle: "medium" });

/** Blocked members or muted creators, newest first, each with a button to undo it. */
export function RelationList({ kind }: { kind: RelationKind }) {
  const copy = COPY[kind];
  const list = useRelationList(kind);
  const remove = useRemoveRelation(kind);
  const [message, setMessage] = useState<string | null>(null);

  if (list.isPending) return <Loading label={copy.loading} />;
  if (list.isError) {
    if (list.error instanceof ApiError && list.error.status === 403) return <NoAccess />;
    return <ErrorState error={list.error} onRetry={() => void list.refetch()} />;
  }
  const rows = list.data.pages.flatMap((p) => p.items);

  return (
    <div className="flex flex-col gap-3">
      {message && (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      )}
      {rows.length === 0 ? (
        <Empty title={copy.empty} hint={copy.hint} />
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 p-4">
              <div className="min-w-0">
                <Link
                  href={`/u/${r.handle}`}
                  className="block truncate rounded-sm font-semibold outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60"
                >
                  {r.displayName}
                </Link>
                <p className="truncate text-sm text-muted-foreground">
                  @{r.handle} · since {since.format(new Date(r.since))}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-11"
                aria-label={`${copy.action} ${r.displayName}`}
                onClick={() => {
                  setMessage(null);
                  remove.mutate(r.handle, { onError: (e) => setMessage(friendlyMessage(e)) });
                }}
              >
                {copy.action}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {list.hasNextPage && (
        <Button type="button" variant="outline" className="h-11 self-center" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? "Loading" : "Load more"}
        </Button>
      )}
    </div>
  );
}
