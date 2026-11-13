"use client";

import { useCallback, useState } from "react";
import { IDLE, markdownIssues, type MarkdownIssue, type SaveState } from "@/features/studio-courses";
import { gigErrorText } from "./helpers";
import { useUpdateGig } from "./queries";
import type { GigPatch } from "./types";

/**
 * Saves one field of a gig at a time and remembers how each went. A field is saved when the seller leaves it (text) or changes it
 * (choices); the badge beside it shows Saving, Saved or why not.
 */
export function useGigFields(gigId: string) {
  const update = useUpdateGig(gigId);
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const [issues, setIssues] = useState<Record<string, MarkdownIssue[]>>({});
  const mutate = update.mutateAsync;

  const save = useCallback(
    async (field: string, patch: GigPatch): Promise<boolean> => {
      setStates((s) => ({ ...s, [field]: { status: "saving" } }));
      setIssues((s) => ({ ...s, [field]: [] }));
      try {
        await mutate(patch);
        setStates((s) => ({ ...s, [field]: { status: "saved" } }));
        return true;
      } catch (e) {
        const found = markdownIssues(e);
        if (found) setIssues((s) => ({ ...s, [field]: found }));
        setStates((s) => ({ ...s, [field]: { status: "error", message: gigErrorText(e) } }));
        return false;
      }
    },
    [mutate],
  );

  /** For a problem found before anything was sent. */
  const fail = useCallback((field: string, message: string) => setStates((s) => ({ ...s, [field]: { status: "error", message } })), []);

  return { save, fail, state: (field: string): SaveState => states[field] ?? IDLE, issues: (field: string): MarkdownIssue[] => issues[field] ?? [] };
}
