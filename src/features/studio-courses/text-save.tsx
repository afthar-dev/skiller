"use client";

import { useId, useState } from "react";
import { Markdown } from "@/components/markdown";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { MarkdownIssues, SaveBadge, type SaveState } from "./controls";
import type { MarkdownIssue } from "./helpers";

type Props = {
  label: string;
  value: string;
  /** Called with the text when the author leaves the field and it differs from what was last saved. */
  onCommit(text: string): void;
  state?: SaveState;
  issues?: MarkdownIssue[];
  multiline?: boolean;
  /** Offer a Preview next to the text (Markdown fields). */
  markdown?: boolean;
  maxLength?: number;
  rows?: number;
  hint?: string;
  disabled?: boolean;
};

/** A text field that saves itself when the author moves on. */
export function TextSave({ label, value, onCommit, state, issues = [], multiline, markdown, maxLength, rows = 6, hint, disabled }: Props) {
  const id = useId();
  const [text, setText] = useState(value);
  const [saved, setSaved] = useState(value);
  const [preview, setPreview] = useState(false);

  function commit() {
    if (text === saved && state?.status !== "error") return;
    setSaved(text);
    onCommit(text);
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={id}>{label}</Label>
        <div className="flex items-center gap-3">
          {markdown && (
            <Button type="button" variant="ghost" size="sm" aria-pressed={preview} onClick={() => setPreview((p) => !p)}>
              {preview ? "Edit" : "Preview"}
            </Button>
          )}
          <SaveBadge state={state} />
        </div>
      </div>
      {markdown && preview ? (
        <div className="min-h-24 rounded-md border border-input p-3">{text.trim() ? <Markdown source={text} headingStart={3} /> : <p className="text-sm text-muted-foreground">Nothing to preview yet.</p>}</div>
      ) : multiline ? (
        <Textarea id={id} value={text} rows={rows} maxLength={maxLength} disabled={disabled} aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => setText(e.target.value)} onBlur={commit} />
      ) : (
        <Input id={id} value={text} maxLength={maxLength} disabled={disabled} className="h-11 text-base md:h-9" aria-describedby={hint ? `${id}-hint` : undefined} onChange={(e) => setText(e.target.value)} onBlur={commit} />
      )}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
      <MarkdownIssues issues={issues} />
    </div>
  );
}
