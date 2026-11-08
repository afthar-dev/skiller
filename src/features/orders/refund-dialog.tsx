"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { createAttemptKeys } from "@/features/checkout";
import { ApiError, api, friendlyMessage, unwrap } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import { orderKeys } from "./queries";

type Props = {
  order: { id: string; totalPaise: string; items: { title: string }[] };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRequested: (orderId: string) => void;
};

/** The API explains a refusal itself (window, progress, an earlier refund); show its words. */
function refusalText(error: unknown): string {
  if (error instanceof ApiError && error.code === "REFUND_NOT_ELIGIBLE") return error.message;
  return friendlyMessage(error);
}

/** Asks for a full refund of one paid order. Finance decides; the API enforces the window and the 30% progress rule. */
export function RefundDialog({ order, open, onOpenChange, onRequested }: Props) {
  const queryClient = useQueryClient();
  const keys = useRef(createAttemptKeys());
  const [reason, setReason] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const reasonId = useId();
  const problemId = useId();

  const request = useMutation({
    mutationFn: async (text: string) => {
      try {
        return unwrap(
          await api.POST("/v1/orders/{id}/refund-requests", {
            params: { path: { id: order.id } },
            body: { reason: text },
            headers: { "Idempotency-Key": keys.current.keyFor(text) },
          }),
        );
      } catch (e) {
        // A refusal is stored under its key and replayed; a dropped connection or a 5xx is the same attempt and keeps the key.
        if (e instanceof ApiError && e.status < 500 && e.code !== "IDEMPOTENCY_IN_PROGRESS") keys.current.renew();
        throw e;
      }
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: orderKeys.all });
      onRequested(order.id);
      onOpenChange(false);
    },
    onError: (e) => setProblem(refusalText(e)),
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (request.isPending) return;
    const text = reason.trim();
    if (!text) {
      setProblem("Tell us the reason for the refund.");
      return;
    }
    setProblem(null);
    request.mutate(text);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Request a refund</DialogTitle>
            <DialogDescription>
              {order.items[0]?.title ?? "This order"}, {formatPaise(order.totalPaise)}. Our team reviews every request.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={reasonId}>Why are you asking for a refund?</Label>
            <Textarea
              id={reasonId}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1000}
              rows={4}
              aria-invalid={problem ? true : undefined}
              aria-describedby={problem ? problemId : undefined}
            />
          </div>
          {problem && (
            <p id={problemId} role="alert" className="text-sm text-error">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={request.isPending}>
              {request.isPending ? "Sending" : "Request refund"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
