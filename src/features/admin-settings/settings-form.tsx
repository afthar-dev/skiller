"use client";

import { useState } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminError, AdminPage, ConfirmDialog, formatDateTime, humanize, isForbidden } from "@/features/admin-kit";
import { formatPaise } from "@/lib/money/format";
import { useSaveSetting, useSettings, type Setting, type SettingValue } from "./queries";

type Draft = Record<string, string | boolean>;

/** The kinds of setting the form can edit. Anything else (a type this app does not know) is shown, never edited. */
export function editableKind(setting: Setting): "number" | "string" | "boolean" | null {
  const type = typeof setting.default;
  return type === "number" || type === "string" || type === "boolean" ? type : null;
}

/** The typed value a draft entry stands for, or null when a number box does not hold a number. */
function parse(setting: Setting, entry: string | boolean): SettingValue | null {
  const kind = editableKind(setting);
  if (kind === "boolean") return entry === true;
  if (kind === "string") return String(entry);
  const text = String(entry).trim();
  if (text === "" || !/^-?\d+(\.\d+)?$/.test(text)) return null;
  return Number(text);
}

/** Settings that take one of a fixed set of values: shown as a choice with a short explanation instead of a text box. */
const CHOICES: Record<string, { options: { value: string; label: string }[]; help: string }> = {
  payout_method: {
    options: [
      { value: "MANUAL", label: "Manual (bank transfer by finance)" },
      { value: "RAZORPAYX", label: "RazorpayX (automatic)" },
    ],
    help: "Manual: finance transfers each approved payout by hand from the company bank account, then marks it paid with the bank reference (UTR) or failed. RazorpayX: approved payouts are sent automatically; it can only be switched on once RazorpayX is configured on the server. Payouts already approved keep the method they were approved under.",
  },
};

const show = (value: unknown): string => (typeof value === "string" ? (value === "" ? "(empty)" : value) : typeof value === "object" ? JSON.stringify(value) : String(value));

/** A money setting (key ends in _paise) with the API's paise number, shown as rupees beside the box. Display only: nothing is computed. */
const rupees = (key: string, value: unknown): string | null => (key.endsWith("_paise") && typeof value === "number" && Number.isInteger(value) && value >= 0 ? formatPaise(String(value)) : null);

/**
 * `/admin/settings`: every platform setting the API lists, as a form made from its type. Changes are reviewed as a before and after list
 * and saved one setting at a time after a confirmation. A setting of a type the form does not know is shown read-only.
 */
export function SettingsForm() {
  const settings = useSettings();
  const save = useSaveSetting();
  const [draft, setDraft] = useState<Draft>({});
  const [reviewing, setReviewing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (settings.isPending) return <Loading label="Loading settings" />;
  if (settings.error && (isForbidden(settings.error) || !settings.data)) return <AdminError error={settings.error} onRetry={() => void settings.refetch()} />;
  const items = settings.data!.items;

  const changes = items
    .filter((s) => editableKind(s) && s.key in draft)
    .map((s) => ({ setting: s, value: parse(s, draft[s.key]) }))
    .filter((c) => c.value !== null && c.value !== c.setting.value) as { setting: Setting; value: SettingValue }[];
  const invalid = items.filter((s) => editableKind(s) && s.key in draft && parse(s, draft[s.key]) === null);
  const set = (key: string, value: string | boolean) => setDraft((d) => ({ ...d, [key]: value }));

  return (
    <AdminPage title="Settings" description="Platform-wide numbers and texts. Changes take effect as soon as they are saved, and are recorded in the audit log.">
      {notice && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      )}
      <form
        aria-label="Settings"
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (changes.length > 0 && invalid.length === 0) setReviewing(true);
        }}
      >
        <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
          {items.map((s) => {
            const kind = editableKind(s);
            const entry = s.key in draft ? draft[s.key] : kind === "boolean" ? Boolean(s.value) : String(s.value);
            const bad = invalid.some((i) => i.key === s.key);
            const money = rupees(s.key, kind === "number" ? parse(s, entry) ?? s.value : s.value);
            return (
              <li key={s.key} className="flex flex-col gap-2 p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <label htmlFor={`set-${s.key}`} className="font-medium">
                    {humanize(s.key)} <span className="text-xs font-normal text-muted-foreground">{s.key}</span>
                  </label>
                  <span className="text-xs text-muted-foreground">
                    Default: {show(s.default)}
                    {s.updatedAt ? ` · changed ${formatDateTime(s.updatedAt)}` : " · never changed"}
                  </span>
                </div>
                {kind === "string" && CHOICES[s.key] ? (
                  <div className="flex flex-col gap-2">
                    <select
                      id={`set-${s.key}`}
                      aria-describedby={`help-${s.key}`}
                      className="min-h-11 max-w-md rounded-md border border-border bg-background px-3 text-sm"
                      value={String(entry)}
                      onChange={(e) => set(s.key, e.target.value)}
                    >
                      {CHOICES[s.key].options.some((o) => o.value === String(entry)) ? null : <option value={String(entry)}>{String(entry)}</option>}
                      {CHOICES[s.key].options.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                    <p id={`help-${s.key}`} className="text-sm text-muted-foreground">
                      {CHOICES[s.key].help}
                    </p>
                  </div>
                ) : kind === null ? (
                  <p id={`set-${s.key}`} className="text-sm break-words">
                    {show(s.value)} <span className="text-muted-foreground">(read only: this app does not know how to edit this kind of setting)</span>
                  </p>
                ) : kind === "boolean" ? (
                  <label className="flex min-h-11 items-center gap-3 text-sm">
                    <input id={`set-${s.key}`} type="checkbox" className="size-4" checked={entry === true} onChange={(e) => set(s.key, e.target.checked)} />
                    {entry === true ? "On" : "Off"}
                  </label>
                ) : (
                  <div className="flex flex-wrap items-center gap-3">
                    <Input
                      id={`set-${s.key}`}
                      className="max-w-md"
                      inputMode={kind === "number" ? "numeric" : undefined}
                      value={String(entry)}
                      onChange={(e) => set(s.key, e.target.value)}
                      aria-invalid={bad}
                    />
                    {money && <span className="text-sm text-muted-foreground">{money}</span>}
                    <Button type="button" variant="ghost" size="sm" onClick={() => set(s.key, String(s.default))} disabled={String(entry) === String(s.default)}>
                      Use default
                    </Button>
                  </div>
                )}
                {bad && <p className="text-sm text-error">Enter a number.</p>}
              </li>
            );
          })}
        </ul>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={changes.length === 0 || invalid.length > 0}>
            Review {changes.length > 0 ? `${changes.length} ${changes.length === 1 ? "change" : "changes"}` : "changes"}
          </Button>
          {changes.length > 0 && (
            <Button type="button" variant="ghost" onClick={() => setDraft({})}>
              Discard
            </Button>
          )}
        </div>
      </form>

      {reviewing && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setReviewing(false)}
          title="Save these settings?"
          description={
            <ul className="mt-2 flex flex-col gap-2 text-left">
              {changes.map((c) => (
                <li key={c.setting.key} className="text-sm break-words">
                  <span className="font-medium">{c.setting.key}</span>: {show(c.setting.value)} <span aria-hidden>→</span>
                  <span className="sr-only"> changes to </span> {show(c.value)}
                </li>
              ))}
            </ul>
          }
          confirmLabel="Save settings"
          onConfirm={async () => {
            let saved = 0;
            for (const c of changes) {
              try {
                await save.mutateAsync({ key: c.setting.key, value: c.value });
              } catch (e) {
                setNotice(saved > 0 ? `Saved ${saved} of ${changes.length}. ${c.setting.key} and the rest were not saved.` : null);
                throw e;
              }
              saved += 1;
              setDraft((d) => Object.fromEntries(Object.entries(d).filter(([key]) => key !== c.setting.key)));
            }
            setNotice(`Saved ${saved} ${saved === 1 ? "setting" : "settings"}.`);
          }}
        />
      )}
    </AdminPage>
  );
}
