"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { adminMessage, filterControl } from "@/features/admin-kit";
import { fieldErrors } from "@/lib/api";
import type { CampaignFields, Segment } from "./queries";

type LastActive = "any" | "withinDays" | "inactiveDays";

type Draft = { name: string; subject: string; bodyMarkdown: string; roles: string; plan: string; interests: string; lastActive: LastActive; days: string; hasPurchased: "any" | "yes" | "no" };

const list = (v: string[] | undefined) => (v ?? []).join(", ");
const split = (text: string): string[] => text.split(",").map((s) => s.trim()).filter(Boolean);

function draftOf(c?: { name: string; subject: string; bodyMarkdown: string; segment: Segment }): Draft {
  const s = c?.segment ?? {};
  const last = s.lastActive as { withinDays?: number; inactiveDays?: number } | undefined;
  return {
    name: c?.name ?? "",
    subject: c?.subject ?? "",
    bodyMarkdown: c?.bodyMarkdown ?? "",
    roles: list(s.roles),
    plan: list(s.plan),
    interests: list(s.interests),
    lastActive: last?.withinDays ? "withinDays" : last?.inactiveDays ? "inactiveDays" : "any",
    days: String(last?.withinDays ?? last?.inactiveDays ?? ""),
    hasPurchased: s.hasPurchased === true ? "yes" : s.hasPurchased === false ? "no" : "any",
  };
}

function segmentOf(d: Draft): Segment {
  const out: Record<string, unknown> = {};
  if (split(d.roles).length) out.roles = split(d.roles);
  if (split(d.plan).length) out.plan = split(d.plan);
  if (split(d.interests).length) out.interests = split(d.interests);
  if (d.lastActive !== "any" && /^\d+$/.test(d.days.trim())) out.lastActive = { [d.lastActive]: Number(d.days) };
  if (d.hasPurchased !== "any") out.hasPurchased = d.hasPurchased === "yes";
  return out as Segment;
}

/** The text an edit would change, so a PATCH carries only what differs. */
export function changedFields(current: CampaignFields, next: CampaignFields): Partial<CampaignFields> {
  return {
    ...(next.name !== current.name ? { name: next.name } : {}),
    ...(next.subject !== current.subject ? { subject: next.subject } : {}),
    ...(next.bodyMarkdown !== current.bodyMarkdown ? { bodyMarkdown: next.bodyMarkdown } : {}),
    ...(JSON.stringify(canonical(next.segment)) !== JSON.stringify(canonical(current.segment)) ? { segment: next.segment } : {}),
  };
}

const canonical = (v: unknown): unknown =>
  Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => [k, canonical(x)])) : v;

/** Compose or edit a draft: name, one-line subject, Markdown body and who it goes to. API validation shows under each field. */
export function CampaignForm({ initial, submitLabel, onSubmit, onCancel }: { initial?: CampaignFields; submitLabel: string; onSubmit: (fields: CampaignFields) => Promise<unknown>; onCancel?: () => void }) {
  const [d, setD] = useState(() => draftOf(initial));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const fields = fieldErrors(error);
  const set = (patch: Partial<Draft>) => setD((s) => ({ ...s, ...patch }));
  const daysOk = d.lastActive === "any" || /^[1-9]\d{0,3}$/.test(d.days.trim());
  const ready = d.name.trim() !== "" && d.subject.trim() !== "" && d.bodyMarkdown.trim() !== "" && daysOk;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy || !ready) return;
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ name: d.name.trim(), subject: d.subject.trim(), bodyMarkdown: d.bodyMarkdown, segment: segmentOf(d) });
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
  }

  const err = (name: string) => fields[name] ?? Object.entries(fields).find(([k]) => k.startsWith(`${name}.`))?.[1];
  const text = (id: string, label: string, name: "name" | "subject", max: number, hint?: string) => (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label} {hint && <span className="font-normal text-muted-foreground">({hint})</span>}
      </label>
      <Input id={id} value={d[name]} maxLength={max} onChange={(e) => set({ [name]: e.target.value })} aria-invalid={Boolean(err(name))} />
      {err(name) && <p className="text-sm text-error">{err(name)}</p>}
    </div>
  );
  const csv = (id: string, label: string, name: "roles" | "plan" | "interests") => (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        {label} <span className="font-normal text-muted-foreground">(comma separated, blank is anyone)</span>
      </label>
      <Input id={id} value={d[name]} onChange={(e) => set({ [name]: e.target.value })} aria-invalid={Boolean(err(`segment.${name}`) || err(name))} />
      {(err(`segment.${name}`) || err(name)) && <p className="text-sm text-error">{err(`segment.${name}`) ?? err(name)}</p>}
    </div>
  );

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      {text("cmp-name", "Name", "name", 100, "only staff see it")}
      {text("cmp-subject", "Subject", "subject", 150, "plain text on one line")}
      <div className="flex flex-col gap-1">
        <label htmlFor="cmp-body" className="text-sm font-medium">
          Message <span className="font-normal text-muted-foreground">(Markdown; no raw HTML; the unsubscribe footer is added for you)</span>
        </label>
        <Textarea id="cmp-body" rows={10} value={d.bodyMarkdown} maxLength={50_000} onChange={(e) => set({ bodyMarkdown: e.target.value })} aria-invalid={Boolean(err("bodyMarkdown"))} />
        {err("bodyMarkdown") && <p className="text-sm text-error">{err("bodyMarkdown")}</p>}
      </div>
      <fieldset className="flex flex-col gap-3 rounded-xl border border-border p-4">
        <legend className="px-1 text-sm font-medium">Who gets it</legend>
        {csv("seg-roles", "Roles", "roles")}
        {csv("seg-plan", "Plans", "plan")}
        {csv("seg-interests", "Interests", "interests")}
        <div className="flex flex-wrap gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="seg-last" className="text-sm font-medium">
              Last active
            </label>
            <select id="seg-last" className={filterControl} value={d.lastActive} onChange={(e) => set({ lastActive: e.target.value as LastActive })}>
              <option value="any">Any time</option>
              <option value="withinDays">Within the last days</option>
              <option value="inactiveDays">Not seen for days</option>
            </select>
          </div>
          {d.lastActive !== "any" && (
            <div className="flex flex-col gap-1">
              <label htmlFor="seg-days" className="text-sm font-medium">
                Days
              </label>
              <Input id="seg-days" inputMode="numeric" value={d.days} onChange={(e) => set({ days: e.target.value })} className="w-24" aria-invalid={!daysOk} />
              {!daysOk && <p className="text-sm text-error">Use a whole number of days.</p>}
            </div>
          )}
          <div className="flex flex-col gap-1">
            <label htmlFor="seg-bought" className="text-sm font-medium">
              Has bought something
            </label>
            <select id="seg-bought" className={filterControl} value={d.hasPurchased} onChange={(e) => set({ hasPurchased: e.target.value as Draft["hasPurchased"] })}>
              <option value="any">Either</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
        </div>
        {err("segment") && <p className="text-sm text-error">{err("segment")}</p>}
      </fieldset>
      {error !== null && Object.keys(fields).length === 0 && (
        <p role="alert" className="text-sm text-error">
          {adminMessage(error)}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={busy || !ready}>
          {busy ? "Saving" : submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
