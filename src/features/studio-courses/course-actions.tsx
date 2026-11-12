"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { studioErrorText } from "./helpers";
import { useCourseAction } from "./queries";

/** Takes a course back from review to draft so it can be edited. */
export function WithdrawButton({ courseId, variant = "default" }: { courseId: string; variant?: "default" | "outline" }) {
  const withdraw = useCourseAction(courseId, "withdraw");
  return (
    <div className="flex flex-col items-start gap-1">
      <Button type="button" variant={variant} disabled={withdraw.isPending} onClick={() => withdraw.mutate()}>
        {withdraw.isPending ? "Withdrawing" : "Withdraw to draft"}
      </Button>
      {withdraw.isError && (
        <p role="alert" className="text-sm text-error">
          {studioErrorText(withdraw.error)}
        </p>
      )}
    </div>
  );
}

/** Archiving takes the course off sale; it asks first. */
export function ArchiveButton({ courseId, title }: { courseId: string; title: string }) {
  const archive = useCourseAction(courseId, "archive");
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        Archive course
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Archive this course?</DialogTitle>
            <DialogDescription>
              {title} leaves the catalog and can no longer be bought. People who already have it keep their access.
            </DialogDescription>
          </DialogHeader>
          {archive.isError && (
            <p role="alert" className="text-sm text-error">
              {studioErrorText(archive.error)}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={archive.isPending}
              onClick={() => archive.mutate(undefined, { onSuccess: () => setOpen(false) })}
            >
              {archive.isPending ? "Archiving" : "Archive"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
