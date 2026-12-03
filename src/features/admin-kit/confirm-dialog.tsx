"use client";

import { useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { adminMessage } from "./errors";

export type ReasonField = {
  label: string;
  /** The action cannot go ahead without it. */
  required?: boolean;
  maxLength?: number;
};

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  /** Styles the confirm button as destructive. */
  destructive?: boolean;
  /** Adds a reason box. A required reason keeps the button off until something is typed. */
  reason?: ReasonField;
  /** Keeps the confirm button off, e.g. until a field in `description` is filled. */
  confirmDisabled?: boolean;
  /**
   * Runs the action. The reason is passed as typed apart from surrounding spaces, `undefined` without a reason field. Resolve to close the
   * dialog; throw to keep it open with the error shown. A step-up demand is answered by the api client and the call retried, so this just awaits.
   */
  onConfirm: (reason: string | undefined) => Promise<unknown>;
};

/** Confirms a destructive or moderation action, with an optional reason. One call per press: the buttons are off while it runs. */
export function ConfirmDialog({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <ConfirmBody {...rest} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function ConfirmBody({ title, description, confirmLabel, destructive, reason, confirmDisabled, onConfirm, onClose }: Omit<Props, "open" | "onOpenChange"> & { onClose: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  const reasonOk = (!reason?.required || text.trim() !== "") && !confirmDisabled;

  async function confirm() {
    if (running.current || !reasonOk) return;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      await onConfirm(reason ? text.trim() : undefined);
      onClose();
    } catch (e) {
      setError(adminMessage(e));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void confirm();
      }}
      className="flex flex-col gap-4"
    >
      <DialogHeader>
        <DialogTitle>{title}</DialogTitle>
        {description && <DialogDescription asChild={typeof description !== "string"}>{typeof description === "string" ? description : <div>{description}</div>}</DialogDescription>}
      </DialogHeader>
      {reason && (
        <div className="flex flex-col gap-1">
          <label htmlFor="confirm-reason" className="text-sm font-medium">
            {reason.label}
            {!reason.required && <span className="font-normal text-muted-foreground"> (optional)</span>}
          </label>
          <Textarea id="confirm-reason" value={text} maxLength={reason.maxLength ?? 500} required={reason.required} onChange={(e) => setText(e.target.value)} />
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" variant={destructive ? "destructive" : "default"} disabled={busy || !reasonOk}>
          {busy ? "Working" : confirmLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
