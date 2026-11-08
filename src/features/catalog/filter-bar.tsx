"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { activeFilterCount, toCatalogSearch, type CatalogQuery } from "./filters";
import { LEVEL_LABELS } from "./types";

type Option<T> = { value: T | undefined; label: string };

const PRICE: Option<NonNullable<CatalogQuery["price"]>>[] = [
  { value: undefined, label: "Any price" },
  { value: "free", label: "Free" },
  { value: "paid", label: "Paid" },
];
const LEVEL: Option<NonNullable<CatalogQuery["level"]>>[] = [
  { value: undefined, label: "Any level" },
  ...(["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const).map((v) => ({ value: v, label: LEVEL_LABELS[v] })),
];
const RATING: Option<number>[] = [
  { value: undefined, label: "Any rating" },
  { value: 4, label: "4 stars and up" },
  { value: 3, label: "3 stars and up" },
];
const SORT: Option<CatalogQuery["sort"]>[] = [
  { value: "relevance", label: "Best match" },
  { value: "newest", label: "Newest" },
  { value: "rating", label: "Top rated" },
  { value: "popular", label: "Popular" },
];

function Chips<T>({ legend, options, value, onPick }: { legend: string; options: Option<T>[]; value: T | undefined; onPick: (v: T | undefined) => void }) {
  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <button
              key={o.label}
              type="button"
              aria-pressed={selected}
              onClick={() => onPick(o.value)}
              className={`min-h-9 rounded-full border px-3 text-sm font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 ${
                selected ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:bg-muted"
              }`}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Fields({ value, onChange }: { value: CatalogQuery; onChange: (next: CatalogQuery) => void }) {
  return (
    <>
      <Chips legend="Price" options={PRICE} value={value.price} onPick={(price) => onChange({ ...value, price, minPrice: undefined, maxPrice: undefined })} />
      <Chips legend="Level" options={LEVEL} value={value.level} onPick={(level) => onChange({ ...value, level })} />
      <Chips legend="Rating" options={RATING} value={value.minRating} onPick={(minRating) => onChange({ ...value, minRating })} />
      <Chips legend="Sort by" options={SORT} value={value.sort} onPick={(sort) => onChange({ ...value, sort: sort ?? "relevance" })} />
    </>
  );
}

/**
 * Search box always; filters as chips from 768 px and in a bottom sheet on phones. The list is a server render, so every change is
 * a navigation to the same page with new search parameters (shareable, back button works).
 */
export function FilterBar({ query, basePath, fixedCategory = false }: { query: CatalogQuery; basePath: string; fixedCategory?: boolean }) {
  const router = useRouter();
  const [text, setText] = useState(query.q ?? "");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState(query);

  function go(next: CatalogQuery) {
    const params = toCatalogSearch(next);
    if (fixedCategory) params.delete("category");
    const qs = params.toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  const count = activeFilterCount(query, fixedCategory);

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <form
          role="search"
          action={basePath}
          className="relative flex-1"
          onSubmit={(e) => {
            e.preventDefault();
            go({ ...query, q: text.trim() || undefined });
          }}
        >
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            name="q"
            type="search"
            aria-label="Search courses"
            placeholder="Search courses"
            maxLength={100}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-11 pl-9"
          />
        </form>
        <Sheet
          open={sheetOpen}
          onOpenChange={(open) => {
            if (open) setDraft(query);
            setSheetOpen(open);
          }}
        >
          <SheetTrigger asChild>
            <Button variant="outline" className="h-11 md:hidden">
              <SlidersHorizontal aria-hidden /> Filters{count > 0 ? ` (${count})` : ""}
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85dvh] overflow-y-auto">
            <SheetHeader>
              <SheetTitle>Filters</SheetTitle>
              <SheetDescription>Narrow the list of courses.</SheetDescription>
            </SheetHeader>
            <div className="space-y-5 px-4">
              <Fields value={draft} onChange={setDraft} />
            </div>
            <SheetFooter className="flex-row gap-2">
              <Button
                className="flex-1"
                onClick={() => {
                  setSheetOpen(false);
                  go(draft);
                }}
              >
                Show courses
              </Button>
              <Button asChild variant="outline" className="flex-1" onClick={() => setSheetOpen(false)}>
                <Link href={query.q ? `${basePath}?q=${encodeURIComponent(query.q)}` : basePath}>Clear filters</Link>
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </div>
      <div className="hidden flex-wrap gap-x-6 gap-y-3 md:flex">
        <Fields value={query} onChange={go} />
      </div>
    </div>
  );
}
