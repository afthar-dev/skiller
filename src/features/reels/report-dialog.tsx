"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { api, friendlyMessage, unwrap } from "@/lib/api";
import type { paths } from "@/lib/api";

type ReportBody = paths["/v1/reports"]["post"]["requestBody"]["content"]["application/json"];
export type ReportReason = ReportBody["reason"];

/**
 * The reasons the API accepts, with what the member reads. Typed by the API's own list: when the API adds or drops a reason, this stops
 * compiling until the screen follows.
 */
export const REPORT_REASONS: Record<ReportReason, string> = {
  SPAM: "Spam or misleading",
  HARASSMENT: "Harassment or bullying",
  HATE: "Hate speech",
  SEXUAL: "Sexual content",
  VIOLENCE: "Violence or dangerous acts",
  MISINFORMATION: "False information",
  COPYRIGHT: "Copyright",
  OTHER: "Something else",
};
const REASONS = Object.keys(REPORT_REASONS) as ReportReason[];

export const NOTE_MAX = 500;

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: { type: ReportBody["targetType"]; id: string };
  /** "this reel", "this comment" or "this message", for the heading. */
  subject: string;
};

/** Asks why, sends the report once, and says thanks. Sending again for the same item is harmless on the API's side, and the button is off while it runs. */
export function ReportDialog({ open, onOpenChange, target, subject }: Props) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const sending = useRef(false);

  async function send() {
    if (!reason || sending.current || state === "sent") return;
    sending.current = true;
    setState("sending");
    setError(null);
    try {
      unwrap(await api.POST("/v1/reports", { body: { targetType: target.type, targetId: target.id, reason, ...(note.trim() ? { note: note.trim() } : {}) } }));
      setState("sent");
    } catch (e) {
      setError(friendlyMessage(e));
      setState("idle");
    } finally {
      sending.current = false;
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        {state === "sent" ? (
          <>
            <DialogHeader>
              <DialogTitle>Thanks for telling us</DialogTitle>
              <DialogDescription>We will look at {subject}. You will not be told the outcome, but your report helps keep Skiller safe.</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </DialogFooter>
          </>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
            className="flex flex-col gap-4"
          >
            <DialogHeader>
              <DialogTitle>Report {subject}</DialogTitle>
              <DialogDescription>What is wrong with it?</DialogDescription>
            </DialogHeader>
            <fieldset className="flex flex-col gap-1">
              <legend className="sr-only">Reason</legend>
              {REASONS.map((r) => (
                <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-2 text-sm hover:bg-muted has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/60">
                  <input type="radio" name="reason" value={r} checked={reason === r} onChange={() => setReason(r)} className="size-4" />
                  {REPORT_REASONS[r]}
                </label>
              ))}
            </fieldset>
            <div className="flex flex-col gap-1">
              <label htmlFor="report-note" className="text-sm font-medium">
                Anything to add? <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <Textarea id="report-note" value={note} maxLength={NOTE_MAX} onChange={(e) => setNote(e.target.value)} />
            </div>
            {error && (
              <p role="alert" className="text-sm text-error">
                {error}
              </p>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!reason || state === "sending"}>
                {state === "sending" ? "Sending" : "Send report"}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
