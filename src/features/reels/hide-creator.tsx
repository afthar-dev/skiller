"use client";

import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api, friendlyMessage, unwrap } from "@/lib/api";
import { hideCreator, showCreator } from "./availability";

/** The member's block and mute lists (Settings > Privacy) read these keys; they are refreshed after a change here. */
const RELATION_KEYS = { block: ["settings", "blocks"], mute: ["settings", "mutes"] } as const;

export type HideKind = "block" | "mute";
export type Person = { id?: string | null; handle?: string | null };

/**
 * Blocks or mutes a person. Their reels, comments and conversations leave every screen at once; if the request fails they come back and the
 * member is told. Block asks first (see BlockDialog); mute does not (it only quiets the feed, and Settings undoes it).
 */
export function useHideCreator() {
  const queryClient = useQueryClient();
  return async (person: Person, kind: HideKind): Promise<boolean> => {
    if (!person.handle) return false;
    hideCreator(person);
    try {
      const options = { params: { path: { handle: person.handle } } };
      if (kind === "block") unwrap(await api.PUT("/v1/blocks/{handle}", options));
      else unwrap(await api.PUT("/v1/mutes/{handle}", options));
      void queryClient.invalidateQueries({ queryKey: RELATION_KEYS[kind] });
      toast.success(kind === "block" ? `Blocked @${person.handle}` : `Muted @${person.handle}`);
      return true;
    } catch (error) {
      showCreator(person);
      toast.error(friendlyMessage(error));
      return false;
    }
  };
}

/** The confirmation before a block. */
export function BlockDialog({ open, onOpenChange, handle, onConfirm }: { open: boolean; onOpenChange: (open: boolean) => void; handle: string; onConfirm: () => void }) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Block @{handle}?</DialogTitle>
          <DialogDescription>
            Neither of you will see the other&apos;s reels or comments. Any follow between you ends, and they cannot follow or comment on you. You can undo this in Settings.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => {
              onOpenChange(false);
              onConfirm();
            }}
          >
            Block
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
