"use client";

import { Check } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatPaise } from "@/lib/money/format";
import { TIER_LABELS, days, revisions, type GigPackage } from "./types";

function PackageBody({ pkg }: { pkg: GigPackage }) {
  return (
    <div className="flex h-full flex-col gap-3 rounded-xl border border-border p-4">
      <div>
        <h3 className="font-display text-base font-bold">{TIER_LABELS[pkg.tier]}</h3>
        <p className="font-semibold">{pkg.name}</p>
      </div>
      <p className="font-display text-2xl font-extrabold tabular-nums">{formatPaise(pkg.pricePaise)}</p>
      {pkg.description && <p className="text-sm break-words whitespace-pre-line text-muted-foreground">{pkg.description}</p>}
      <dl className="space-y-1 text-sm">
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Delivery</dt>
          <dd>{days(pkg.deliveryDays)}</dd>
        </div>
        <div className="flex justify-between gap-3">
          <dt className="text-muted-foreground">Revisions</dt>
          <dd>{revisions(pkg.revisions)}</dd>
        </div>
      </dl>
      {pkg.features.length > 0 && (
        <ul className="space-y-1 text-sm">
          {pkg.features.map((f, i) => (
            <li key={`${f}-${i}`} className="flex gap-2">
              <Check aria-hidden className="mt-0.5 size-4 shrink-0" />
              <span className="break-words">{f}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The packages: one at a time behind tabs on phones, side by side from 768 px. Every price and detail is the API's own text. */
export function PackageTabs({ packages }: { packages: GigPackage[] }) {
  if (packages.length === 0) return <p className="text-sm text-muted-foreground">This seller has not listed packages yet.</p>;
  const first = packages[0].tier;
  return (
    <Tabs defaultValue={first} className="gap-3">
      <TabsList aria-label="Packages" className="w-full md:hidden">
        {packages.map((p) => (
          <TabsTrigger key={p.tier} value={p.tier} className="min-h-9">
            {TIER_LABELS[p.tier]}
          </TabsTrigger>
        ))}
      </TabsList>
      <div className="md:grid md:grid-cols-[repeat(auto-fit,minmax(14rem,1fr))] md:gap-4">
        {packages.map((p) => (
          // Mounted always: tabs hide the others on phones, the grid shows them all from 768 px.
          <TabsContent key={p.tier} value={p.tier} forceMount className="data-[state=inactive]:hidden md:data-[state=inactive]:block">
            <PackageBody pkg={p} />
          </TabsContent>
        ))}
      </div>
    </Tabs>
  );
}
