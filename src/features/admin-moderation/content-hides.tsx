"use client";

import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { AdminPage, adminMessage, filterControl } from "@/features/admin-kit";
import { CONTENT_KINDS, useSetHidden, type ContentKind } from "./queries";

/**
 * `/admin/content`: hide a learner's review, question or answer, or show it again, by its id. The id is on the row in the moderation queue
 * (a question and an answer share one report type, so the kind is picked here). A reason is required either way and goes to the audit log.
 */
export function ContentHides() {
  const params = useSearchParams();
  const [kind, setKind] = useState<ContentKind>("review");
  const [id, setId] = useState(params?.get("id") ?? "");
  const [reason, setReason] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const set = useSetHidden();
  const ready = id.trim() !== "" && reason.trim() !== "" && !set.isPending;

  async function submit(hidden: boolean) {
    if (!ready) return;
    setError(null);
    setResult(null);
    try {
      const state = await set.mutateAsync({ kind, id: id.trim(), hidden, reason: reason.trim() });
      setResult(`${CONTENT_KINDS.find((k) => k.kind === kind)?.label} ${state.id} is now ${state.hidden ? "hidden" : "shown"}.`);
      setReason("");
    } catch (e) {
      setError(e);
    }
  }

  return (
    <AdminPage title="Content hides" description="Take a review, question or answer down without a strike, or put it back. Everything is recorded with your reason.">
      <form
        onSubmit={(e: FormEvent) => e.preventDefault()}
        aria-label="Hide or show content"
        className="flex max-w-xl flex-col gap-4"
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="hide-kind" className="text-sm font-medium">
            What is it?
          </label>
          <select id="hide-kind" className={filterControl} value={kind} onChange={(e) => setKind(e.target.value as ContentKind)}>
            {CONTENT_KINDS.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="hide-id" className="text-sm font-medium">
            ID
          </label>
          <Input id="hide-id" value={id} onChange={(e) => setId(e.target.value)} maxLength={64} />
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="hide-reason" className="text-sm font-medium">
            Reason
          </label>
          <Textarea id="hide-reason" value={reason} maxLength={1000} onChange={(e) => setReason(e.target.value)} />
        </div>
        {error !== null && (
          <p role="alert" className="text-sm text-error">
            {adminMessage(error)}
          </p>
        )}
        {result && (
          <p role="status" className="text-sm">
            {result}
          </p>
        )}
        <div className="flex gap-2">
          <Button type="button" variant="destructive" disabled={!ready} onClick={() => void submit(true)}>
            Hide
          </Button>
          <Button type="button" variant="outline" disabled={!ready} onClick={() => void submit(false)}>
            Show again
          </Button>
        </div>
      </form>
    </AdminPage>
  );
}
