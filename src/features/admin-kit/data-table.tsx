"use client";

import type { ReactNode } from "react";
import { Empty, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { AdminError, isForbidden } from "./errors";

export type Column<T> = {
  id: string;
  /** The column heading. On a phone it labels the value inside each card. */
  header: string;
  cell: (row: T) => ReactNode;
  className?: string;
};

/** The part of a react-query result a table needs, so any list query fits. */
export type TableQuery<T> = {
  data?: { items: T[]; nextCursor?: string | null };
  isPending: boolean;
  error: unknown;
  refetch: () => unknown;
};

type Props<T> = {
  /** Accessible name of the table. */
  label: string;
  columns: Column<T>[];
  rowKey: (row: T) => string;
  query: TableQuery<T>;
  /** The cursor in the url ("" for the first page) and how to move: the page is whatever the url says. */
  cursor: string;
  onCursor: (cursor: string) => void;
  /** Empty state. `filtered` swaps in the "no match" copy and a way to clear. */
  empty: { title: string; hint?: string; filteredTitle?: string; filteredHint?: string };
  filtered?: boolean;
  onClear?: () => void;
};

/**
 * A list page: loading, error (a 403 is the no-access state), empty, then the rows with the API's cursor paging. The cursor lives in
 * the url and the data is keyed by it, so a page is never mixed with another filter's rows. Rows are a table from 768 px and cards below.
 */
export function DataTable<T>({ label, columns, rowKey, query, cursor, onCursor, empty, filtered, onClear }: Props<T>) {
  if (query.isPending) return <Loading label={`Loading ${label.toLowerCase()}`} />;
  if (query.error && (isForbidden(query.error) || !query.data)) return <AdminError error={query.error} onRetry={() => void query.refetch()} />;
  const page = query.data;
  if (!page || (page.items.length === 0 && !cursor)) {
    return (
      <div className="rounded-xl border border-border">
        <Empty
          title={filtered ? (empty.filteredTitle ?? "Nothing matches") : empty.title}
          hint={filtered ? (empty.filteredHint ?? "Try different words or clear a filter.") : empty.hint}
          action={
            filtered && onClear ? (
              <Button variant="outline" onClick={onClear}>
                Clear filters
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <table aria-label={label} className="w-full border-collapse text-left text-sm max-md:block">
        <thead className="max-md:sr-only">
          <tr className="border-b border-border text-xs tracking-wide text-muted-foreground uppercase">
            {columns.map((c) => (
              <th key={c.id} scope="col" className="px-3 py-2 font-medium">
                {c.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="max-md:block">
          {page.items.map((row) => (
            <tr key={rowKey(row)} className="border-b border-border align-top max-md:mb-3 max-md:block max-md:rounded-xl max-md:border max-md:p-3">
              {columns.map((c) => (
                <td key={c.id} data-label={c.header} className={`px-3 py-3 max-md:flex max-md:justify-between max-md:gap-4 max-md:px-0 max-md:py-1 max-md:before:shrink-0 max-md:before:text-xs max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)] ${c.className ?? ""}`}>
                  {c.cell(row)}
                </td>
              ))}
            </tr>
          ))}
          {page.items.length === 0 && (
            <tr className="max-md:block">
              <td colSpan={columns.length} className="px-3 py-6 text-center text-muted-foreground max-md:block">
                No more rows.
              </td>
            </tr>
          )}
        </tbody>
      </table>
      <nav aria-label={`${label} pages`} className="flex items-center justify-between gap-2">
        {cursor ? (
          <Button variant="outline" onClick={() => onCursor("")}>
            First page
          </Button>
        ) : (
          <span />
        )}
        {page.nextCursor && (
          <Button variant="outline" onClick={() => onCursor(page.nextCursor as string)}>
            Next page
          </Button>
        )}
      </nav>
    </div>
  );
}
