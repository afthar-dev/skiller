"use client";

import { useCallback, useState } from "react";
import { IDLE, type SaveState } from "./controls";
import { markdownIssues, studioErrorText, type MarkdownIssue } from "./helpers";
import { useUpdateCourse } from "./queries";
import type { CoursePatch } from "./types";

/**
 * Saves one field of a course at a time and remembers how each went. A field is saved when the author leaves it (text) or changes it
 * (choices); the badge beside it shows Saving, Saved or why not.
 */
export function useCourseFields(courseId: string) {
  const update = useUpdateCourse(courseId);
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const [issues, setIssues] = useState<Record<string, MarkdownIssue[]>>({});
  const mutate = update.mutateAsync;

  const save = useCallback(
    async (field: string, patch: CoursePatch): Promise<boolean> => {
      setStates((s) => ({ ...s, [field]: { status: "saving" } }));
      setIssues((s) => ({ ...s, [field]: [] }));
      try {
        await mutate(patch);
        setStates((s) => ({ ...s, [field]: { status: "saved" } }));
        return true;
      } catch (e) {
        const found = markdownIssues(e);
        if (found) setIssues((s) => ({ ...s, [field]: found }));
        setStates((s) => ({ ...s, [field]: { status: "error", message: studioErrorText(e) } }));
        return false;
      }
    },
    [mutate],
  );

  /** For a problem found before anything was sent. */
  const fail = useCallback((field: string, message: string) => setStates((s) => ({ ...s, [field]: { status: "error", message } })), []);

  return { save, fail, state: (field: string): SaveState => states[field] ?? IDLE, issues: (field: string): MarkdownIssue[] => issues[field] ?? [] };
}
