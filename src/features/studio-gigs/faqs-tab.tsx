"use client";

import { ArrowDown, ArrowUp } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { gigErrorText } from "./helpers";
import { useUpdateGig } from "./queries";
import type { StudioGig } from "./types";

type Row = { key: number; question: string; answer: string };

/** Questions buyers ask: add, reorder and delete, then save the list as a whole. */
export function FaqsTab({ gig, locked }: { gig: StudioGig; locked: boolean }) {
  const update = useUpdateGig(gig.id);
  const [next, setNext] = useState(gig.faqs.length + 1);
  const [rows, setRows] = useState<Row[]>(() => gig.faqs.map((f, i) => ({ key: i, ...f })));
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const change = (fn: (r: Row[]) => Row[]) => {
    setSaved(false);
    setRows(fn);
  };
  function move(index: number, by: -1 | 1) {
    change((r) => {
      const copy = [...r];
      const [item] = copy.splice(index, 1);
      copy.splice(index + by, 0, item);
      return copy;
    });
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (update.isPending || locked) return;
    const faqs = rows.map((r) => ({ question: r.question.trim(), answer: r.answer.trim() }));
    const empty = faqs.findIndex((f) => !f.question || !f.answer);
    if (empty >= 0) return setProblem(`Question ${empty + 1} needs both a question and an answer. Fill it in or delete it.`);
    setProblem(null);
    try {
      await update.mutateAsync({ faqs });
      setSaved(true);
    } catch (e) {
      setProblem(gigErrorText(e));
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex max-w-2xl flex-col gap-4">
      <fieldset disabled={locked} className="flex min-w-0 flex-col gap-4 disabled:opacity-90">
        <legend className="sr-only">Questions and answers</legend>
        <p className="text-sm text-muted-foreground">Answer what buyers ask before they message you. Plain text, up to 10 questions. A question can be up to 200 characters and an answer up to 1,000.</p>
        {rows.length === 0 && <p className="text-sm">No questions yet.</p>}
        <ol className="flex flex-col gap-3">
          {rows.map((row, i) => (
            <li key={row.key} className="flex flex-col gap-2 rounded-xl border border-border p-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`faq-${gig.id}-${row.key}-q`}>Question {i + 1}</Label>
                <Input id={`faq-${gig.id}-${row.key}-q`} value={row.question} className="h-11 text-base md:h-9" onChange={(e) => change((r) => r.map((x) => (x.key === row.key ? { ...x, question: e.target.value } : x)))} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`faq-${gig.id}-${row.key}-a`}>Answer {i + 1}</Label>
                <Textarea id={`faq-${gig.id}-${row.key}-a`} rows={3} value={row.answer} onChange={(e) => change((r) => r.map((x) => (x.key === row.key ? { ...x, answer: e.target.value } : x)))} />
              </div>
              {!locked && (
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" aria-label={`Move question ${i + 1} earlier`} disabled={i === 0} onClick={() => move(i, -1)}>
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button type="button" variant="outline" size="sm" aria-label={`Move question ${i + 1} later`} disabled={i === rows.length - 1} onClick={() => move(i, 1)}>
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button type="button" variant="outline" size="sm" aria-label={`Delete question ${i + 1}`} onClick={() => change((r) => r.filter((x) => x.key !== row.key))}>
                    Delete
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      </fieldset>
      {!locked && (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setNext((n) => n + 1);
              change((r) => [...r, { key: next, question: "", answer: "" }]);
            }}
          >
            Add a question
          </Button>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? "Saving" : "Save questions"}
          </Button>
          {saved && (
            <span role="status" className="text-sm text-muted-foreground">
              Questions saved
            </span>
          )}
        </div>
      )}
      {problem && (
        <p role="alert" className="text-sm text-error">
          Not saved. {problem}
        </p>
      )}
    </form>
  );
}
