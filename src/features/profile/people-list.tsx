"use client";

import Link from "next/link";
import { Empty, ErrorState, Loading, NoAccess } from "@/components/page-states";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ApiError } from "@/lib/api";
import { colourFor, initials } from "./format";
import { useProfilePeople } from "./queries";

/** Followers or following of `handle`, loaded a page at a time. */
export function PeopleList({ handle, kind }: { handle: string; kind: "followers" | "following" }) {
  const query = useProfilePeople(handle, kind);

  if (query.isPending) return <Loading label={kind === "followers" ? "Loading followers" : "Loading following"} />;
  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 403) return <NoAccess />;
    return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  }
  const people = query.data.pages.flatMap((p) => p.items);
  if (people.length === 0) {
    return <Empty title={kind === "followers" ? "No followers yet" : "Not following anyone yet"} />;
  }
  return (
    <div>
      <ul className="divide-y divide-border">
        {people.map((p) => (
          <li key={p.id}>
            <Link
              href={`/u/${p.handle}`}
              className="flex min-h-14 items-center gap-3 rounded-md px-1 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60"
            >
              <Avatar className="size-10" aria-hidden>
                <AvatarFallback className="text-sm font-bold text-white" style={{ backgroundColor: colourFor(p.handle) }}>
                  {initials(p.displayName)}
                </AvatarFallback>
              </Avatar>
              <span className="min-w-0">
                <span className="block truncate font-semibold">{p.displayName}</span>
                <span className="block truncate text-sm text-muted-foreground">@{p.handle}</span>
                {p.headline && <span className="block truncate text-sm">{p.headline}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {query.hasNextPage && (
        <div className="flex justify-center p-4">
          <Button variant="outline" className="h-11" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>
            {query.isFetchingNextPage ? "Loading" : "Load more"}
          </Button>
        </div>
      )}
    </div>
  );
}
