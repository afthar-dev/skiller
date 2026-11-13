"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

export type UrlFilters<K extends string> = {
  /** Each filter's value from the url; "" when absent. Validate it before use. */
  values: Record<K, string>;
  /** The page cursor from the url; "" for the first page. */
  cursor: string;
  /** How many filters are set. */
  active: number;
  /**
   * Changes filters. The cursor is dropped: a cursor only means something for the filters that made it. Pass `{ keepCursor: true }` for a
   * parameter that is not a filter (the row open in a side panel), which must not send the list back to its first page.
   */
  set(patch: Partial<Record<K, string>>, options?: { keepCursor?: boolean }): void;
  /** Moves to the page behind `cursor` ("" for the first page), keeping the filters. */
  setCursor(cursor: string): void;
  /** Clears every filter and the cursor. */
  clear(): void;
};

/**
 * Filters and page cursor kept in the url, so a list is shareable, survives a reload and works with back and forward. Each change is a
 * new history entry. Other query parameters on the page are left alone.
 */
export function useUrlFilters<K extends string>(keys: readonly K[]): UrlFilters<K> {
  const params = useSearchParams();
  const pathname = usePathname() ?? "";
  const router = useRouter();

  const values = Object.fromEntries(keys.map((k) => [k, params?.get(k) ?? ""])) as Record<K, string>;
  const cursor = params?.get("cursor") ?? "";

  function go(mutate: (next: URLSearchParams) => void) {
    const next = new URLSearchParams(params?.toString() ?? "");
    mutate(next);
    const qs = next.toString();
    router.push(qs ? `${pathname}?${qs}` : pathname);
  }

  return {
    values,
    cursor,
    active: keys.filter((k) => values[k] !== "").length,
    set: (patch, options) =>
      go((next) => {
        for (const [k, v] of Object.entries(patch) as [K, string | undefined][]) {
          if (v) next.set(k, v);
          else next.delete(k);
        }
        if (!options?.keepCursor) next.delete("cursor");
      }),
    setCursor: (c) => go((next) => (c ? next.set("cursor", c) : next.delete("cursor"))),
    clear: () =>
      go((next) => {
        keys.forEach((k) => next.delete(k));
        next.delete("cursor");
      }),
  };
}

/** `value` when it is one of `allowed`, else "" (a hand-edited url shows the unfiltered list, not an error). */
export const oneOf = <T extends string>(value: string, allowed: readonly T[]): T | "" => allowed.find((a) => a === value) ?? "";
