"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { activeGigFilterCount, paiseToPriceBox, priceBoxToPaise, toGigSearch, type GigQuery } from "./filters";

export type CategoryOption = { slug: string; name: string };

const SORT: { value: GigQuery["sort"]; label: string }[] = [
  { value: "relevance", label: "Best match" },
  { value: "newest", label: "Newest" },
  { value: "price_asc", label: "Price: low to high" },
  { value: "price_desc", label: "Price: high to low" },
];

function Chips<T extends string>({
  legend,
  options,
  value,
  onPick,
}: {
  legend: string;
  options: { value: T | undefined; label: string }[];
  value: T | undefined;
  onPick: (v: T | undefined) => void;
}) {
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

/** Starting price in rupees. Typed text becomes the paise the url carries only when it is an amount; otherwise the box says so. */
function PriceRange({ value, onChange }: { value: GigQuery; onChange: (next: GigQuery) => void }) {
  const id = useId();
  const [min, setMin] = useState(paiseToPriceBox(value.minPrice));
  const [max, setMax] = useState(paiseToPriceBox(value.maxPrice));
  const [error, setError] = useState<string | null>(null);

  function apply() {
    const lo = priceBoxToPaise(min);
    const hi = priceBoxToPaise(max);
    if (lo === null || hi === null) return setError("Enter prices in rupees, for example 500.");
    if (lo && hi && BigInt(lo) > BigInt(hi)) return setError("The lowest price is above the highest.");
    setError(null);
    onChange({ ...value, minPrice: lo, maxPrice: hi });
  }

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1.5 text-xs font-semibold text-muted-foreground">Starting price (₹)</legend>
      <div className="flex items-end gap-2">
        <div className="w-24">
          <Label htmlFor={`${id}-min`} className="sr-only">
            Lowest price in rupees
          </Label>
          <Input id={`${id}-min`} inputMode="decimal" placeholder="Min" value={min} onChange={(e) => setMin(e.target.value)} className="h-9" />
        </div>
        <span aria-hidden className="pb-2 text-muted-foreground">
          to
        </span>
        <div className="w-24">
          <Label htmlFor={`${id}-max`} className="sr-only">
            Highest price in rupees
          </Label>
          <Input id={`${id}-max`} inputMode="decimal" placeholder="Max" value={max} onChange={(e) => setMax(e.target.value)} className="h-9" />
        </div>
        <Button type="button" variant="outline" className="h-9" onClick={apply}>
          Apply
        </Button>
      </div>
      {error && (
        <p role="alert" className="mt-1 text-sm text-error">
          {error}
        </p>
      )}
    </fieldset>
  );
}

function Fields({ value, onChange, categories }: { value: GigQuery; onChange: (next: GigQuery) => void; categories: CategoryOption[] }) {
  return (
    <>
      {categories.length > 0 && (
        <Chips
          legend="Category"
          options={[{ value: undefined, label: "All categories" }, ...categories.map((c) => ({ value: c.slug, label: c.name }))]}
          value={value.category}
          onPick={(category) => onChange({ ...value, category })}
        />
      )}
      {/* Keyed by the stored range, so Clear filters and the back button reset the boxes. */}
      <PriceRange key={`${value.minPrice ?? ""}-${value.maxPrice ?? ""}`} value={value} onChange={onChange} />
      <Chips legend="Sort by" options={SORT} value={value.sort} onPick={(sort) => onChange({ ...value, sort: sort ?? "relevance" })} />
    </>
  );
}

/**
 * Search box always; filters inline from 768 px and in a bottom sheet on phones. The list is a server render, so every change is a
 * navigation to the same page with new search parameters (shareable, back button works).
 */
export function FilterBar({ query, basePath, categories }: { query: GigQuery; basePath: string; categories: CategoryOption[] }) {
  const router = useRouter();
  const [text, setText] = useState(query.q ?? "");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState(query);

  function go(next: GigQuery) {
    const qs = toGigSearch(next).toString();
    router.push(qs ? `${basePath}?${qs}` : basePath);
  }

  const count = activeGigFilterCount(query);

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
          <Input name="q" type="search" aria-label="Search gigs" placeholder="Search gigs" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} className="h-11 pl-9" />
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
              <SheetDescription>Narrow the list of gigs.</SheetDescription>
            </SheetHeader>
            <div className="space-y-5 px-4">
              <Fields value={draft} onChange={setDraft} categories={categories} />
            </div>
            <SheetFooter className="flex-row gap-2">
              <Button
                className="flex-1"
                onClick={() => {
                  setSheetOpen(false);
                  go(draft);
                }}
              >
                Show gigs
              </Button>
              <Button asChild variant="outline" className="flex-1" onClick={() => setSheetOpen(false)}>
                <Link href={query.q ? `${basePath}?q=${encodeURIComponent(query.q)}` : basePath}>Clear filters</Link>
              </Button>
            </SheetFooter>
          </SheetContent>
        </Sheet>
      </div>
      <div className="hidden flex-wrap gap-x-6 gap-y-3 md:flex">
        <Fields value={query} onChange={go} categories={categories} />
      </div>
    </div>
  );
}
