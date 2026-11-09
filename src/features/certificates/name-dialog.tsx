"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, friendlyMessage, unwrap } from "@/lib/api";
import { certificateKeys, type Certificate } from "./queries";

export const NAME_MAX = 200;

type Props = {
  certificate: { id: string; courseTitle: string };
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNamed?: (certificate: Certificate) => void;
};

/**
 * Names a certificate that is waiting for it. The name is set once and printed on the PDF and the public verify page, so the dialog
 * asks for it, then shows it back and says it cannot be changed; only the confirmation sends it.
 */
export function NameDialog({ certificate, open, onOpenChange, onNamed }: Props) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [name, setName] = useState("");
  const [confirming, setConfirming] = useState(false);

  const send = useMutation({
    mutationFn: async (value: string): Promise<Certificate> =>
      unwrap(await api.POST("/v1/me/certificates/{id}/name", { params: { path: { id: certificate.id } }, body: { name: value } })),
    onSuccess: async (named) => {
      await queryClient.invalidateQueries({ queryKey: certificateKeys.all });
      onNamed?.(named);
      onOpenChange(false);
    },
  });

  const trimmed = name.trim();
  const length = Array.from(trimmed).length;
  const valid = length > 0 && length <= NAME_MAX;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!valid) return;
    if (!confirming) setConfirming(true);
    else if (!send.isPending) send.mutate(trimmed);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          setConfirming(false);
          send.reset();
        }
        onOpenChange(next);
      }}
    >
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{confirming ? "Is this name right?" : "Add your name"}</DialogTitle>
            <DialogDescription>
              {confirming
                ? `This is the name that will be printed on your certificate for ${certificate.courseTitle}. It cannot be changed afterwards.`
                : `Your certificate for ${certificate.courseTitle} is ready. Enter the name to print on it, as you want it to appear.`}
            </DialogDescription>
          </DialogHeader>

          {confirming ? (
            <p className="rounded-lg border border-border p-3 text-center font-display text-lg font-bold break-words">{trimmed}</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={inputId}>Your full name</Label>
              <Input id={inputId} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-invalid={length > NAME_MAX ? true : undefined} />
              <p className={`text-xs tabular-nums ${length > NAME_MAX ? "text-error" : "text-muted-foreground"}`}>
                {length} / {NAME_MAX}
              </p>
            </div>
          )}

          {send.isError && (
            <p role="alert" className="text-sm text-error">
              {friendlyMessage(send.error)}
            </p>
          )}

          <DialogFooter>
            {confirming ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setConfirming(false);
                    send.reset();
                  }}
                >
                  Change the name
                </Button>
                <Button type="submit" disabled={send.isPending}>
                  {send.isPending ? "Saving" : "Yes, use this name"}
                </Button>
              </>
            ) : (
              <>
                <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={!valid}>
                  Continue
                </Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
