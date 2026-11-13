"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { paiseToRupees, rupeesToPaise } from "@/lib/money/rupees";
import { wholeNumber } from "./create-gig-dialog";
import { gigErrorText, priceLimits } from "./helpers";
import { useUpdateGig } from "./queries";
import { TIERS, TIER_LABELS, type GigPackage, type GigTier, type PackageBody, type StudioGig } from "./types";

type Draft = { enabled: boolean; name: string; description: string; price: string; days: string; revisions: string; features: string };

const blank = (tier: GigTier): Draft => ({ enabled: tier === "BASIC", name: TIER_LABELS[tier], description: "", price: "", days: "3", revisions: "1", features: "" });

function draftOf(tier: GigTier, saved: GigPackage | undefined): Draft {
  if (!saved) return blank(tier);
  return {
    enabled: true,
    name: saved.name,
    description: saved.description,
    price: paiseToRupees(saved.pricePaise),
    days: String(saved.deliveryDays),
    revisions: String(saved.revisions),
    features: saved.features.join("\n"),
  };
}

/** One draft per tier, BASIC always present. Null for a tier with a field that is not a number or amount, with the field named. */
function toBody(tier: GigTier, d: Draft): { body: PackageBody } | { problem: string } {
  const label = TIER_LABELS[tier];
  const name = d.name.trim();
  if (!name) return { problem: `${label}: give the package a name.` };
  const pricePaise = rupeesToPaise(d.price);
  if (pricePaise === null) return { problem: `${label}: enter the price in rupees, for example 1500 or 1500.50.` };
  const deliveryDays = wholeNumber(d.days);
  if (deliveryDays === null || deliveryDays < 1) return { problem: `${label}: enter the delivery time in days as a whole number.` };
  const revisions = wholeNumber(d.revisions);
  if (revisions === null) return { problem: `${label}: enter the revisions as a whole number. 0 is allowed.` };
  const features = d.features.split("\n").map((f) => f.trim()).filter(Boolean);
  return { body: { tier, name, description: d.description.trim(), pricePaise, deliveryDays, revisions, features } };
}

function PackageCard({ tier, draft, locked, error, onChange, onToggle }: { tier: GigTier; draft: Draft; locked: boolean; error?: string; onChange(next: Draft): void; onToggle?: () => void }) {
  const id = useId();
  const label = TIER_LABELS[tier];
  const set = (patch: Partial<Draft>) => onChange({ ...draft, ...patch });
  if (!draft.enabled) {
    return (
      <section aria-label={`${label} package`} className="flex items-center justify-between gap-3 rounded-xl border border-dashed border-border p-4">
        <p className="font-medium">{label} package</p>
        {!locked && (
          <Button type="button" variant="outline" size="sm" onClick={onToggle}>
            Add {label} package
          </Button>
        )}
      </section>
    );
  }
  return (
    <section aria-label={`${label} package`} className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-lg font-bold">{label}</h3>
        {onToggle && !locked && (
          <Button type="button" variant="outline" size="sm" onClick={onToggle}>
            Remove {label} package
          </Button>
        )}
        {!onToggle && <span className="text-sm text-muted-foreground">Required</span>}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-name`}>{label} name</Label>
          <Input id={`${id}-name`} value={draft.name} className="h-11 text-base md:h-9" onChange={(e) => set({ name: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-price`}>{label} price in rupees</Label>
          <Input id={`${id}-price`} inputMode="decimal" value={draft.price} aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-error` : undefined} className="h-11 text-base md:h-9" onChange={(e) => set({ price: e.target.value })} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-description`}>{label} description</Label>
        <Textarea id={`${id}-description`} rows={3} value={draft.description} onChange={(e) => set({ description: e.target.value })} />
        <p className="text-sm text-muted-foreground">What the buyer gets. Up to 500 characters.</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-days`}>{label} delivery in days</Label>
          <Input id={`${id}-days`} inputMode="numeric" value={draft.days} className="h-11 text-base md:h-9" onChange={(e) => set({ days: e.target.value })} />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-revisions`}>{label} revisions</Label>
          <Input id={`${id}-revisions`} inputMode="numeric" value={draft.revisions} className="h-11 text-base md:h-9" onChange={(e) => set({ revisions: e.target.value })} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-features`}>{label} features</Label>
        <Textarea id={`${id}-features`} rows={3} value={draft.features} onChange={(e) => set({ features: e.target.value })} />
        <p className="text-sm text-muted-foreground">One per line. Up to 10, each up to 100 characters.</p>
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}

/** One package per tier: Basic is always there, Standard and Premium can be added or removed. Packages are saved together. */
export function PackagesTab({ gig, locked }: { gig: StudioGig; locked: boolean }) {
  const update = useUpdateGig(gig.id);
  const [drafts, setDrafts] = useState<Record<GigTier, Draft>>(() => ({
    BASIC: draftOf("BASIC", gig.packages.find((p) => p.tier === "BASIC")),
    STANDARD: draftOf("STANDARD", gig.packages.find((p) => p.tier === "STANDARD")),
    PREMIUM: draftOf("PREMIUM", gig.packages.find((p) => p.tier === "PREMIUM")),
  }));
  const [problem, setProblem] = useState<string | null>(null);
  const [priceTier, setPriceTier] = useState<GigTier | null>(null);
  const [saved, setSaved] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (update.isPending || locked) return;
    setSaved(false);
    setPriceTier(null);
    const bodies: PackageBody[] = [];
    // One entry per enabled tier, in tier order, BASIC first and always: the list can never hold two of a tier or lack Basic.
    for (const tier of TIERS) {
      if (!drafts[tier].enabled) continue;
      const result = toBody(tier, drafts[tier]);
      if ("problem" in result) return setProblem(result.problem);
      bodies.push(result.body);
    }
    setProblem(null);
    try {
      await update.mutateAsync({ packages: bodies });
      setSaved(true);
    } catch (e) {
      const limits = priceLimits(e);
      if (limits?.index != null) setPriceTier(bodies[limits.index]?.tier ?? null);
      setProblem(gigErrorText(e));
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-2xl flex-col gap-4">
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4 disabled:opacity-90">
        <legend className="sr-only">Packages</legend>
        <p className="text-sm text-muted-foreground">Offer one to three packages. Basic is required. Buyers pay you outside Skiller, so these prices are for display.</p>
        {TIERS.map((tier) => (
          <PackageCard
            key={tier}
            tier={tier}
            draft={drafts[tier]}
            locked={locked}
            error={priceTier === tier ? problem ?? undefined : undefined}
            onChange={(next) => {
              setSaved(false);
              setDrafts((d) => ({ ...d, [tier]: next }));
            }}
            onToggle={tier === "BASIC" ? undefined : () => setDrafts((d) => ({ ...d, [tier]: d[tier].enabled ? { ...d[tier], enabled: false } : { ...blank(tier), enabled: true } }))}
          />
        ))}
      </fieldset>
      {!locked && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? "Saving" : "Save packages"}
          </Button>
          {saved && (
            <span role="status" className="text-sm text-muted-foreground">
              Packages saved
            </span>
          )}
        </div>
      )}
      {problem && priceTier === null && (
        <p role="alert" className="text-sm text-error">
          Not saved. {problem}
        </p>
      )}
    </form>
  );
}
