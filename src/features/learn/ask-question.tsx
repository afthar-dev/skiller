"use client";

import { useMutation } from "@tanstack/react-query";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { friendlyMessage } from "@/lib/api";

export const QUESTION_MAX = 2000;
export const ANSWER_MAX = 5000;

/**
 * A plain-text box with a length limit and a Send button. Used for a question (2000 characters) and an answer (5000). What is typed is
 * sent as text and shown as text: line breaks are kept, nothing is parsed.
 */
export function TextPost({
  label,
  submitLabel,
  max,
  send,
  onSent,
  rows = 3,
}: {
  label: string;
  submitLabel: string;
  max: number;
  send: (body: string) => Promise<unknown>;
  onSent: () => void;
  rows?: number;
}) {
  const [body, setBody] = useState("");
  const post = useMutation({
    mutationFn: send,
    onSuccess: () => {
      setBody("");
      onSent();
    },
  });
  const text = body.trim();
  const tooLong = Array.from(body).length > max;
  const id = useId();

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (text && !tooLong && !post.isPending) post.mutate(text);
      }}
    >
      <label htmlFor={id} className="text-sm font-semibold">
        {label}
      </label>
      <Textarea id={id} value={body} onChange={(e) => setBody(e.target.value)} rows={rows} aria-invalid={tooLong} aria-describedby={`${id}-count`} />
      <div className="flex items-center justify-between gap-3">
        <p id={`${id}-count`} className={`text-xs tabular-nums ${tooLong ? "text-error" : "text-muted-foreground"}`}>
          {Array.from(body).length} / {max}
        </p>
        <Button type="submit" className="h-11" disabled={!text || tooLong || post.isPending}>
          {post.isPending ? "Sending" : submitLabel}
        </Button>
      </div>
      {post.isError && (
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(post.error)}
        </p>
      )}
    </form>
  );
}

/** Ask a question about a lesson. */
export function AskQuestion({ send, onSent }: { send: (body: string) => Promise<unknown>; onSent: () => void }) {
  return <TextPost label="Ask a question" submitLabel="Post question" max={QUESTION_MAX} send={send} onSent={onSent} />;
}
