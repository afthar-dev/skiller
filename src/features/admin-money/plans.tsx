"use client";

import { useState, type FormEvent } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { AdminError, AdminPage, PermissionGate, StatusChip, adminMessage, filterControl, formatDateTime } from "@/features/admin-kit";
import { fieldErrors } from "@/lib/api";
import { bpsToPercent, formatPaise } from "@/lib/money/format";
import { useCreatePlan, useCreatePlanVersion, usePlans, type Plan, type PlanLimitsInput, type PlanVersion, type PlanVersionBody } from "./queries";

type Draft = {
  pricePaise: string;
  interval: "MONTH" | "YEAR";
  commissionBps: string;
  maxPublishedCourses: string;
  storageGb: string;
  reelsPerDay: string;
  orgSeats: string;
  maxActiveGigs: string;
  analyticsLevel: "basic" | "standard" | "advanced";
  creatorCoupons: boolean;
};

const count = (v: unknown): string => (typeof v === "number" ? String(v) : "");

function draftFrom(v?: PlanVersion): Draft {
  const l = (v?.limits ?? {}) as Record<string, unknown>;
  const level = l.analytics_level;
  return {
    pricePaise: v?.pricePaise ?? "",
    interval: v?.interval ?? "MONTH",
    commissionBps: v ? String(v.commissionBps) : "",
    maxPublishedCourses: count(l.max_published_courses),
    storageGb: count(l.storage_gb),
    reelsPerDay: count(l.reels_per_day),
    orgSeats: count(l.org_seats),
    maxActiveGigs: count(l.max_active_gigs),
    analyticsLevel: level === "standard" || level === "advanced" ? level : "basic",
    creatorCoupons: l.creator_coupons === true,
  };
}

const WHOLE = /^\d{1,9}$/;
/** A blank count means "no limit" (null). Anything else must be a whole number. */
const limit = (text: string): number | null | undefined => (text.trim() === "" ? null : WHOLE.test(text.trim()) ? Number(text.trim()) : undefined);

/** The API body from the form, or the first thing wrong with it. The API still validates; this only stops obvious typos. */
function bodyOf(d: Draft): { body: PlanVersionBody } | { local: Record<string, string> } {
  const local: Record<string, string> = {};
  if (!/^(0|[1-9]\d{0,14})$/.test(d.pricePaise.trim())) local.pricePaise = "Enter whole paise, for example 49900.";
  if (!/^\d{1,5}$/.test(d.commissionBps.trim()) || Number(d.commissionBps) > 10_000) local.commissionBps = "Enter basis points from 0 to 10000.";
  const limits: Record<string, number | null | undefined> = {
    max_published_courses: limit(d.maxPublishedCourses),
    storage_gb: limit(d.storageGb),
    reels_per_day: limit(d.reelsPerDay),
    org_seats: limit(d.orgSeats),
  };
  const names: Record<string, string> = { max_published_courses: "Published courses", storage_gb: "Storage", reels_per_day: "Reels per day", org_seats: "Seats" };
  for (const [k, v] of Object.entries(limits)) if (v === undefined) local[k] = `${names[k]}: a whole number, or leave blank for no limit.`;
  const gigs = d.maxActiveGigs.trim() === "" ? undefined : limit(d.maxActiveGigs);
  if (gigs === undefined && d.maxActiveGigs.trim() !== "") local.max_active_gigs = "Active gigs: a whole number, or leave blank for the plan's default.";
  if (Object.keys(local).length > 0) return { local };
  const out: PlanLimitsInput = {
    max_published_courses: limits.max_published_courses as number | null,
    storage_gb: limits.storage_gb as number | null,
    reels_per_day: limits.reels_per_day as number | null,
    org_seats: limits.org_seats as number | null,
    analytics_level: d.analyticsLevel,
    creator_coupons: d.creatorCoupons,
    ...(d.maxActiveGigs.trim() !== "" ? { max_active_gigs: gigs as number | null } : {}),
  };
  return { body: { pricePaise: d.pricePaise.trim(), interval: d.interval, commissionBps: Number(d.commissionBps), limits: out } };
}

/** The error for one form field: ours first, then the API's (its keys may be nested, such as `limits.storage_gb`). */
function errorFor(name: string, local: Record<string, string>, remote: Record<string, string>): string | undefined {
  if (local[name]) return local[name];
  const key = Object.keys(remote).find((k) => k === name || k.endsWith(`.${name}`));
  return key ? remote[key] : undefined;
}

function Field({ id, label, hint, error, children }: { id: string; label: string; hint?: string; error?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label} {hint && <span className="font-normal text-muted-foreground">({hint})</span>}
      </label>
      {children}
      {error && (
        <p id={`${id}-error`} className="text-sm text-error">
          {error}
        </p>
      )}
    </div>
  );
}

function VersionFields({ draft, set, local, remote }: { draft: Draft; set: (patch: Partial<Draft>) => void; local: Record<string, string>; remote: Record<string, string> }) {
  const err = (n: string) => errorFor(n, local, remote);
  const text = (id: string, label: string, name: keyof Draft, field: string, hint?: string) => (
    <Field id={id} label={label} hint={hint} error={err(field)}>
      <Input id={id} inputMode="numeric" value={String(draft[name])} onChange={(e) => set({ [name]: e.target.value } as Partial<Draft>)} aria-invalid={Boolean(err(field))} aria-describedby={err(field) ? `${id}-error` : undefined} />
    </Field>
  );
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {text("v-price", "Price in paise", "pricePaise", "pricePaise", /^\d+$/.test(draft.pricePaise) ? formatPaise(draft.pricePaise) : "0 is free")}
        <Field id="v-interval" label="Billed every" error={err("interval")}>
          <select id="v-interval" className={filterControl} value={draft.interval} onChange={(e) => set({ interval: e.target.value as Draft["interval"] })}>
            <option value="MONTH">Month</option>
            <option value="YEAR">Year</option>
          </select>
        </Field>
        {text("v-commission", "Commission in basis points", "commissionBps", "commissionBps", /^\d+$/.test(draft.commissionBps) ? `${bpsToPercent(draft.commissionBps)}%` : "2000 is 20%")}
        <Field id="v-analytics" label="Analytics level" error={err("analytics_level")}>
          <select id="v-analytics" className={filterControl} value={draft.analyticsLevel} onChange={(e) => set({ analyticsLevel: e.target.value as Draft["analyticsLevel"] })}>
            <option value="basic">Basic</option>
            <option value="standard">Standard</option>
            <option value="advanced">Advanced</option>
          </select>
        </Field>
        {text("v-courses", "Published courses", "maxPublishedCourses", "max_published_courses", "blank is no limit")}
        {text("v-storage", "Storage in GB", "storageGb", "storage_gb", "blank is no limit")}
        {text("v-reels", "Reels per day", "reelsPerDay", "reels_per_day", "blank is no limit")}
        {text("v-seats", "Organisation seats", "orgSeats", "org_seats", "blank is no limit")}
        {text("v-gigs", "Active gigs", "maxActiveGigs", "max_active_gigs", "blank is the plan's default")}
      </div>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className="size-4" checked={draft.creatorCoupons} onChange={(e) => set({ creatorCoupons: e.target.checked })} />
        Creators on this plan can make their own coupons
      </label>
    </>
  );
}

function VersionDialog({ plan, onClose }: { plan: Plan; onClose: () => void }) {
  const create = useCreatePlanVersion();
  const latest = [...plan.versions].sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  const [draft, setDraft] = useState(() => draftFrom(latest));
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const remote = fieldErrors(error);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (create.isPending) return;
    const result = bodyOf(draft);
    if ("local" in result) return setLocal(result.local);
    setLocal({});
    setError(null);
    try {
      await create.mutateAsync({ planId: plan.id, body: result.body });
      onClose();
    } catch (err) {
      setError(err);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="flex max-h-[80vh] flex-col gap-4 overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New version of {plan.name}</DialogTitle>
            <DialogDescription>Existing versions never change. People already subscribed stay on theirs.</DialogDescription>
          </DialogHeader>
          <VersionFields draft={draft} set={(p) => setDraft((d) => ({ ...d, ...p }))} local={local} remote={remote} />
          {error !== null && Object.keys(remote).length === 0 && (
            <p role="alert" className="text-sm text-error">
              {adminMessage(error)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Saving" : "Add version"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function PlanDialog({ onClose }: { onClose: () => void }) {
  const create = useCreatePlan();
  const [key, setKey] = useState("");
  const [name, setName] = useState("");
  const [audience, setAudience] = useState<"CREATOR" | "ORG">("CREATOR");
  const [draft, setDraft] = useState(() => draftFrom());
  const [local, setLocal] = useState<Record<string, string>>({});
  const [error, setError] = useState<unknown>(null);
  const remote = fieldErrors(error);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (create.isPending) return;
    const result = bodyOf(draft);
    if ("local" in result) return setLocal(result.local);
    setLocal({});
    setError(null);
    try {
      await create.mutateAsync({ key: key.trim(), name: name.trim(), audience, version: result.body });
      onClose();
    } catch (err) {
      setError(err);
    }
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={save} className="flex max-h-[80vh] flex-col gap-4 overflow-y-auto">
          <DialogHeader>
            <DialogTitle>New plan</DialogTitle>
            <DialogDescription>A plan starts with one version. Change it later by adding another.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="p-key" label="Key" hint="lower case, digits, underscores" error={errorFor("key", local, remote)}>
              <Input id="p-key" value={key} maxLength={41} onChange={(e) => setKey(e.target.value)} aria-invalid={Boolean(errorFor("key", local, remote))} />
            </Field>
            <Field id="p-name" label="Name" error={errorFor("name", local, remote)}>
              <Input id="p-name" value={name} maxLength={100} onChange={(e) => setName(e.target.value)} aria-invalid={Boolean(errorFor("name", local, remote))} />
            </Field>
            <Field id="p-audience" label="For" error={errorFor("audience", local, remote)}>
              <select id="p-audience" className={filterControl} value={audience} onChange={(e) => setAudience(e.target.value as "CREATOR" | "ORG")}>
                <option value="CREATOR">Creators</option>
                <option value="ORG">Organisations</option>
              </select>
            </Field>
          </div>
          <VersionFields draft={draft} set={(p) => setDraft((d) => ({ ...d, ...p }))} local={local} remote={remote} />
          {error !== null && Object.keys(remote).length === 0 && (
            <p role="alert" className="text-sm text-error">
              {adminMessage(error)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Saving" : "Create plan"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function limitText(value: unknown): string {
  return value === null || value === undefined ? "No limit" : String(value);
}

/** `/admin/plans`: every plan with all its versions. Prices and commissions are the API's values. */
export function PlansPage() {
  const query = usePlans();
  const [creating, setCreating] = useState(false);
  const [versioning, setVersioning] = useState<Plan | null>(null);
  return (
    <AdminPage
      title="Plans"
      description="Subscription plans. A version never changes once made; add a new one instead."
      actions={
        <PermissionGate permission="billing.plans.manage">
          <Button onClick={() => setCreating(true)}>New plan</Button>
        </PermissionGate>
      }
    >
      {query.isPending ? (
        <Loading label="Loading plans" />
      ) : query.error || !query.data ? (
        <AdminError error={query.error} onRetry={() => void query.refetch()} />
      ) : query.data.items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No plans yet.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {query.data.items.map((plan) => (
            <li key={plan.id} className="flex flex-col gap-3 rounded-xl border border-border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-lg font-bold">{plan.name}</h2>
                  <span className="text-xs text-muted-foreground">
                    {plan.key} · {plan.audience === "ORG" ? "Organisations" : "Creators"}
                  </span>
                  <StatusChip status={plan.isActive ? "ACTIVE" : "OFF"} label={plan.isActive ? "Active" : "Inactive"} />
                </div>
                <PermissionGate permission="billing.plans.manage">
                  <Button variant="outline" size="sm" aria-label={`New version of ${plan.name}`} onClick={() => setVersioning(plan)}>
                    New version
                  </Button>
                </PermissionGate>
              </div>
              <ul aria-label={`${plan.name} versions`} className="flex flex-col gap-2">
                {plan.versions.map((v) => {
                  const l = v.limits as Record<string, unknown>;
                  return (
                    <li key={v.id} className="rounded-md bg-muted p-3 text-sm">
                      <p className="font-medium">
                        {formatPaise(v.pricePaise, { free: true })} / {v.interval === "YEAR" ? "year" : "month"} · commission {bpsToPercent(v.commissionBps)}%
                      </p>
                      <p className="text-muted-foreground">
                        Courses {limitText(l.max_published_courses)} · storage {limitText(l.storage_gb)} GB · reels/day {limitText(l.reels_per_day)} · seats {limitText(l.org_seats)} · analytics {String(l.analytics_level ?? "—")} · creator coupons {l.creator_coupons ? "yes" : "no"}
                      </p>
                      <p className="text-xs text-muted-foreground">Made {formatDateTime(v.createdAt)}</p>
                    </li>
                  );
                })}
              </ul>
            </li>
          ))}
        </ul>
      )}
      {creating && <PlanDialog onClose={() => setCreating(false)} />}
      {versioning && <VersionDialog plan={versioning} onClose={() => setVersioning(null)} />}
    </AdminPage>
  );
}
