"use client";

import { useState } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AdminError, AdminPage, ConfirmDialog, StatusChip, formatDateTime, prettyJson, isForbidden } from "@/features/admin-kit";
import { useFlags, useSaveFlag, type Flag, type FlagRules } from "./queries";

const KEY_PATTERN = /^[a-z][a-z0-9_]{1,62}$/;
const MAX_IDS = 1000;

type Form = { enabled: boolean; percent: string; ids: string };

const formOf = (flag: Pick<Flag, "enabled" | "rules">): Form => ({
  enabled: flag.enabled,
  percent: flag.rules?.percent === undefined ? "" : String(flag.rules.percent),
  ids: (flag.rules?.allowUserIds ?? []).join("\n"),
});

/** The complete rules a form stands for, `null` for none, or a string saying what is wrong. The API replaces rules as sent, so this is always the whole object. */
export function rulesOf(form: Pick<Form, "percent" | "ids">): FlagRules | null | string {
  const ids = [...new Set(form.ids.split(/[\s,]+/).filter(Boolean))];
  if (ids.some((id) => id.length > 100)) return "A user id is longer than 100 characters.";
  if (ids.length > MAX_IDS) return `At most ${MAX_IDS} user ids.`;
  const text = form.percent.trim();
  let percent: number | undefined;
  if (text !== "") {
    if (!/^\d{1,3}$/.test(text) || Number(text) > 100) return "Percent is a whole number from 0 to 100.";
    percent = Number(text);
  }
  if (percent === undefined && ids.length === 0) return null;
  return { ...(ids.length > 0 ? { allowUserIds: ids } : {}), ...(percent !== undefined ? { percent } : {}) };
}

function FlagFields({ id, form, onChange }: { id: string; form: Form; onChange: (f: Form) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
        <input type="checkbox" className="size-4" checked={form.enabled} onChange={(e) => onChange({ ...form, enabled: e.target.checked })} />
        Enabled
      </label>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-percent`} className="text-sm font-medium">
          Percent of members <span className="font-normal text-muted-foreground">(optional, 0 to 100)</span>
        </label>
        <Input id={`${id}-percent`} className="w-32" inputMode="numeric" value={form.percent} onChange={(e) => onChange({ ...form, percent: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor={`${id}-ids`} className="text-sm font-medium">
          Always on for these user ids <span className="font-normal text-muted-foreground">(one per line, optional)</span>
        </label>
        <Textarea id={`${id}-ids`} rows={3} value={form.ids} onChange={(e) => onChange({ ...form, ids: e.target.value })} />
      </div>
    </div>
  );
}

type Pending = { key: string; enabled: boolean; rules: FlagRules | null; before: { enabled: boolean; rules: FlagRules | null } | null };

function FlagCard({ flag, onReview }: { flag: Flag; onReview: (p: Pending) => void }) {
  const [form, setForm] = useState<Form>(formOf(flag));
  const rules = rulesOf(form);
  const invalid = typeof rules === "string";
  const dirty = !invalid && (form.enabled !== flag.enabled || prettyJson(rules) !== prettyJson(flag.rules ?? null));
  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-medium">{flag.key}</h2>
        <div className="flex items-center gap-2">
          <StatusChip status={flag.enabled ? "ON" : "OFF"} label={flag.enabled ? "On" : "Off"} />
          <span className="text-xs text-muted-foreground">changed {formatDateTime(flag.updatedAt)}</span>
        </div>
      </div>
      <FlagFields id={`flag-${flag.key}`} form={form} onChange={setForm} />
      {invalid && <p className="text-sm text-error">{rules}</p>}
      <div>
        <Button
          variant="outline"
          disabled={!dirty}
          aria-label={`Review changes to ${flag.key}`}
          onClick={() => !invalid && onReview({ key: flag.key, enabled: form.enabled, rules, before: { enabled: flag.enabled, rules: flag.rules ?? null } })}
        >
          Review changes
        </Button>
      </div>
    </li>
  );
}

function NewFlag({ onReview }: { onReview: (p: Pending) => void }) {
  const [key, setKey] = useState("");
  const [form, setForm] = useState<Form>({ enabled: false, percent: "", ids: "" });
  const rules = rulesOf(form);
  const keyOk = KEY_PATTERN.test(key);
  return (
    <section aria-label="New flag" className="flex flex-col gap-3 rounded-xl border border-dashed border-border p-4">
      <h2 className="font-medium">New flag</h2>
      <div className="flex flex-col gap-1">
        <label htmlFor="new-flag-key" className="text-sm font-medium">
          Key
        </label>
        <Input id="new-flag-key" className="max-w-sm" value={key} onChange={(e) => setKey(e.target.value)} aria-invalid={key !== "" && !keyOk} />
        <p className={key !== "" && !keyOk ? "text-sm text-error" : "text-sm text-muted-foreground"}>Lower-case letters, digits and underscores, starting with a letter. A key cannot be renamed.</p>
      </div>
      <FlagFields id="new-flag" form={form} onChange={setForm} />
      {typeof rules === "string" && <p className="text-sm text-error">{rules}</p>}
      <div>
        <Button variant="outline" disabled={!keyOk || typeof rules === "string"} onClick={() => typeof rules !== "string" && onReview({ key, enabled: form.enabled, rules, before: null })}>
          Review new flag
        </Button>
      </div>
    </section>
  );
}

/**
 * `/admin/flags`: feature flags as the API lists them. Each edit is shown as before and after and saved only after a confirmation. A save
 * always sends the whole flag (its state and its complete rules, or null for none), because the API replaces the rules as sent.
 */
export function FlagsManager() {
  const flags = useFlags();
  const save = useSaveFlag();
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (flags.isPending) return <Loading label="Loading flags" />;
  if (flags.error && (isForbidden(flags.error) || !flags.data)) return <AdminError error={flags.error} onRetry={() => void flags.refetch()} />;

  return (
    <AdminPage title="Feature flags" description="Switch features on for everyone, a percentage of members, or named members. Changes are recorded in the audit log.">
      {notice && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      )}
      {flags.data!.items.length === 0 && <p className="text-sm text-muted-foreground">No flags yet.</p>}
      <ul className="flex flex-col gap-3">
        {flags.data!.items.map((f) => (
          // Keyed by the saved state too, so a save (or a change from elsewhere) refills the card from the API.
          <FlagCard key={`${f.key}:${f.updatedAt}`} flag={f} onReview={setPending} />
        ))}
      </ul>
      <NewFlag onReview={setPending} />

      {pending && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setPending(null)}
          title={pending.before ? `Save ${pending.key}?` : `Create ${pending.key}?`}
          description={
            <div className="mt-2 grid gap-2 text-left sm:grid-cols-2">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Before</p>
                <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">{pending.before ? prettyJson(pending.before) : "(new flag)"}</pre>
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">After</p>
                <pre className="overflow-x-auto rounded-md bg-muted p-2 text-xs">{prettyJson({ enabled: pending.enabled, rules: pending.rules })}</pre>
              </div>
            </div>
          }
          confirmLabel="Save flag"
          onConfirm={async () => {
            await save.mutateAsync({ key: pending.key, enabled: pending.enabled, rules: pending.rules });
            setNotice(`Saved ${pending.key}.`);
          }}
        />
      )}
    </AdminPage>
  );
}
