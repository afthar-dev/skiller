"use client";

import { useRef, useState } from "react";
import { ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "./controls";
import { studioErrorText } from "./helpers";
import { useQuiz, useSaveQuiz } from "./queries";
import type { QuizBody, StudioQuiz } from "./types";

type OptionDraft = { key: string; id?: string; text: string; isCorrect: boolean };
type QuestionDraft = { key: string; id?: string; prompt: string; kind: "SINGLE" | "MULTIPLE"; options: OptionDraft[] };

const fromQuiz = (quiz: StudioQuiz | null): QuestionDraft[] =>
  quiz?.questions.map((q) => ({ key: q.id, id: q.id, prompt: q.prompt, kind: q.kind, options: q.options.map((o) => ({ key: o.id, id: o.id, text: o.text, isCorrect: o.isCorrect })) })) ?? [];

/** What is wrong with the quiz, in words, before anything is sent. */
function quizProblems(questions: QuestionDraft[]): string[] {
  const out: string[] = [];
  questions.forEach((q, i) => {
    const n = i + 1;
    if (!q.prompt.trim()) out.push(`Question ${n} has no text.`);
    if (q.options.length < 2) out.push(`Question ${n} needs at least 2 options.`);
    if (q.options.some((o) => !o.text.trim())) out.push(`Question ${n} has an empty option.`);
    const correct = q.options.filter((o) => o.isCorrect).length;
    if (correct === 0) out.push(`Question ${n} needs a correct answer.`);
    if (q.kind === "SINGLE" && correct > 1) out.push(`Question ${n} allows one correct answer.`);
  });
  return out;
}

export function QuizEditor({ courseId, lessonId, readOnly }: { courseId: string; lessonId: string; readOnly: boolean }) {
  const quiz = useQuiz(courseId, lessonId);
  if (quiz.isPending) return <Loading label="Loading the quiz" />;
  if (quiz.isError) return <ErrorState error={quiz.error} onRetry={() => void quiz.refetch()} />;
  return <QuizForm courseId={courseId} lessonId={lessonId} quiz={quiz.data} readOnly={readOnly} />;
}

function QuizForm({ courseId, lessonId, quiz, readOnly }: { courseId: string; lessonId: string; quiz: StudioQuiz | null; readOnly: boolean }) {
  const save = useSaveQuiz(courseId, lessonId);
  const counter = useRef(0);
  const fresh = () => `new-${++counter.current}`;
  const [passPct, setPassPct] = useState(String(quiz?.passPct ?? 70));
  const [questions, setQuestions] = useState<QuestionDraft[]>(() => fromQuiz(quiz));
  const [problems, setProblems] = useState<string[]>([]);
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);

  const edit = (next: QuestionDraft[]) => {
    setMessage(null);
    setQuestions(next);
  };
  const patchQuestion = (key: string, change: (q: QuestionDraft) => QuestionDraft) => edit(questions.map((q) => (q.key === key ? change(q) : q)));

  function setKind(q: QuestionDraft, kind: QuestionDraft["kind"]): QuestionDraft {
    if (kind === "MULTIPLE") return { ...q, kind };
    let seen = false;
    return { ...q, kind, options: q.options.map((o) => (o.isCorrect && !seen ? ((seen = true), o) : { ...o, isCorrect: false })) };
  }

  async function onSave() {
    const pct = Number(passPct);
    const found = quizProblems(questions);
    if (!Number.isInteger(pct) || pct < 1 || pct > 100) found.unshift("The pass mark is a whole number from 1 to 100.");
    setProblems(found);
    if (found.length > 0) return;
    const body: QuizBody = {
      passPct: pct,
      questions: questions.map((q) => ({
        ...(q.id ? { id: q.id } : {}),
        prompt: q.prompt.trim(),
        kind: q.kind,
        options: q.options.map((o) => ({ ...(o.id ? { id: o.id } : {}), text: o.text.trim(), isCorrect: o.isCorrect })),
      })),
    };
    setMessage(null);
    try {
      // The saved quiz comes back with ids for everything new; adopting them keeps the next save pointing at the same questions.
      const saved = await save.mutateAsync(body);
      setQuestions(fromQuiz(saved));
      setPassPct(String(saved.passPct));
      setMessage({ kind: "saved", text: "Quiz saved" });
    } catch (e) {
      setMessage({ kind: "error", text: studioErrorText(e) });
    }
  }

  return (
    <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4">
      <legend className="text-sm font-medium">Quiz</legend>
      <div className="flex max-w-xs flex-col gap-1.5">
        <label htmlFor={`pass-${lessonId}`} className="text-sm font-medium">
          Pass mark (%)
        </label>
        <Input id={`pass-${lessonId}`} inputMode="numeric" value={passPct} className="h-11 text-base md:h-9" onChange={(e) => setPassPct(e.target.value)} />
      </div>

      {questions.length === 0 && <p className="text-sm text-muted-foreground">No questions yet.</p>}
      <ol className="flex flex-col gap-4">
        {questions.map((q, qi) => (
          <li key={q.key} className="flex flex-col gap-3 rounded-lg border border-border p-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium" htmlFor={`q-${q.key}`}>
                Question {qi + 1}
              </label>
              <Textarea id={`q-${q.key}`} rows={2} maxLength={1000} value={q.prompt} onChange={(e) => patchQuestion(q.key, (x) => ({ ...x, prompt: e.target.value }))} />
            </div>
            <div className="flex max-w-xs flex-col gap-1.5">
              <label className="text-sm font-medium" htmlFor={`k-${q.key}`}>
                Answer type
              </label>
              <Select id={`k-${q.key}`} value={q.kind} onChange={(e) => patchQuestion(q.key, (x) => setKind(x, e.target.value as QuestionDraft["kind"]))}>
                <option value="SINGLE">One correct answer</option>
                <option value="MULTIPLE">Several correct answers</option>
              </Select>
            </div>
            <ul className="flex flex-col gap-2">
              {q.options.map((o, oi) => (
                <li key={o.key} className="flex items-center gap-2">
                  <input
                    type={q.kind === "SINGLE" ? "radio" : "checkbox"}
                    name={`correct-${q.key}`}
                    checked={o.isCorrect}
                    aria-label={`Option ${oi + 1} of question ${qi + 1} is correct`}
                    className="size-5 shrink-0 accent-primary"
                    onChange={(e) =>
                      patchQuestion(q.key, (x) => ({
                        ...x,
                        options: x.options.map((p) => (p.key === o.key ? { ...p, isCorrect: e.target.checked } : q.kind === "SINGLE" ? { ...p, isCorrect: false } : p)),
                      }))
                    }
                  />
                  <Input
                    aria-label={`Option ${oi + 1} of question ${qi + 1}`}
                    value={o.text}
                    maxLength={500}
                    className="h-11 min-w-0 flex-1 text-base md:h-9"
                    onChange={(e) => patchQuestion(q.key, (x) => ({ ...x, options: x.options.map((p) => (p.key === o.key ? { ...p, text: e.target.value } : p)) }))}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    aria-label={`Remove option ${oi + 1} of question ${qi + 1}`}
                    onClick={() => patchQuestion(q.key, (x) => ({ ...x, options: x.options.filter((p) => p.key !== o.key) }))}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={q.options.length >= 10}
                onClick={() => patchQuestion(q.key, (x) => ({ ...x, options: [...x.options, { key: fresh(), text: "", isCorrect: false }] }))}
              >
                Add option
              </Button>
              <Button type="button" variant="outline" size="sm" aria-label={`Remove question ${qi + 1}`} onClick={() => edit(questions.filter((x) => x.key !== q.key))}>
                Remove question
              </Button>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" variant="secondary" onClick={() => edit([...questions, { key: fresh(), prompt: "", kind: "SINGLE", options: [{ key: fresh(), text: "", isCorrect: false }, { key: fresh(), text: "", isCorrect: false }] }])}>
          Add question
        </Button>
        <Button type="button" disabled={save.isPending} onClick={() => void onSave()}>
          {save.isPending ? "Saving" : "Save quiz"}
        </Button>
        {message?.kind === "saved" && (
          <span role="status" className="text-sm text-muted-foreground">
            {message.text}
          </span>
        )}
      </div>
      {problems.length > 0 && (
        <ul role="alert" className="list-disc pl-5 text-sm text-error">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {message?.kind === "error" && (
        <p role="alert" className="text-sm text-error">
          Not saved. {message.text}
        </p>
      )}
    </fieldset>
  );
}
