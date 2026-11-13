"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { filterControl } from "./admin-page";
import { humanize } from "./status-chip";
import type { UrlFilters } from "./use-url-filters";

export type FilterField =
  | { name: string; label: string; kind: "text" }
  | { name: string; label: string; kind: "date" }
  | { name: string; label: string; kind: "select"; options: readonly string[]; labels?: Record<string, string> };

/** One row of filters for a list page. Every value lives in the url (through `url.set`), and the boxes always show what the url says. */
export function FilterBar<K extends string>({ label, fields, url }: { label: string; fields: FilterField[]; url: UrlFilters<K> }) {
  const values = url.values as Record<string, string>;
  return (
    <form
      key={fields.map((f) => values[f.name]).join("|")}
      role="search"
      aria-label={label}
      className="flex flex-wrap items-end gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const patch: Record<string, string> = {};
        for (const f of fields) patch[f.name] = String(data.get(f.name) ?? "").trim();
        url.set(patch as Partial<Record<K, string>>);
      }}
    >
      {fields.map((f) => (
        <div key={f.name} className="flex flex-col gap-1">
          <label htmlFor={`f-${f.name}`} className="text-sm font-medium">
            {f.label}
          </label>
          {f.kind === "select" ? (
            <select id={`f-${f.name}`} name={f.name} defaultValue={values[f.name]} className={filterControl}>
              <option value="">Any</option>
              {f.options.map((o) => (
                <option key={o} value={o}>
                  {f.labels?.[o] ?? humanize(o)}
                </option>
              ))}
            </select>
          ) : (
            <Input id={`f-${f.name}`} name={f.name} type={f.kind === "date" ? "date" : "text"} defaultValue={values[f.name]} className={f.kind === "date" ? "w-40" : "w-52"} maxLength={100} />
          )}
        </div>
      ))}
      <Button type="submit">Filter</Button>
    </form>
  );
}
