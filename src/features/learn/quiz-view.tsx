"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { useState } from "react";
import { ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { api, friendlyMessage, unwrap } from "@/lib/api";
import { learnKeys } from "./queries";
import { QuizResult } from "./quiz-result";
import type { Quiz, QuizAttempt, QuizQuestion } from "./types";

type Answers = Record<string, string[]>;

const quizKey = (id: string) => ["me", "learning", "quiz", id] as const;

function useQuiz(id: string) {
  return useQuery({
    queryKey: quizKey(id),
    queryFn: async (): Promise<Quiz> => unwrap(await api.GET("/v1/learn/quizzes/{id}", { params: { path: { id } } })),
  });
}

/** Questions with the learner's choices to make. Text only: a prompt or option is never parsed as Markdown or HTML. */
function Questions({ questions, answers, onChange }: { questions: QuizQuestion[]; answers: Answers; onChange: (id: string, optionIds: string[]) => void }) {
  return (
    <div className="flex flex-col gap-6">
      {questions.map((q, i) => {
        const chosen = answers[q.id] ?? [];
        const multiple = q.kind === "MULTIPLE";
        return (
          <fieldset key={q.id} className="flex flex-col gap-2">
            <legend className="mb-1 text-base font-semibold whitespace-pre-line">
              <span>{i + 1}. </span>
              <span>{q.prompt}</span>
            </legend>
            {multiple && <p className="text-sm text-muted-foreground">Choose all that apply.</p>}
            {q.options.map((o) => (
              <label key={o.id} className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/60">
                <input
                  type={multiple ? "checkbox" : "radio"}
                  name={q.id}
                  value={o.id}
                  checked={chosen.includes(o.id)}
                  onChange={(e) => {
                    if (!multiple) onChange(q.id, [o.id]);
                    else onChange(q.id, e.target.checked ? [...chosen, o.id] : chosen.filter((id) => id !== o.id));
                  }}
                  className="size-5 shrink-0 accent-[hsl(var(--primary))]"
                />
                <span className="min-w-0 whitespace-pre-line">{o.text}</span>
              </label>
            ))}
          </fieldset>
        );
      })}
    </div>
  );
}

/** Questions after a pass, with the right answers marked. Only called with answers the API sent. */
function Review({ questions, correct, picked }: { questions: QuizQuestion[]; correct: Record<string, string[]>; picked?: Answers }) {
  return (
    <ol className="flex flex-col gap-6">
      {questions.map((q, i) => (
        <li key={q.id} className="flex flex-col gap-2">
          <p className="text-base font-semibold whitespace-pre-line">
            <span>{i + 1}. </span>
            <span>{q.prompt}</span>
          </p>
          <ul className="flex flex-col gap-2">
            {q.options.map((o) => {
              const right = (correct[q.id] ?? []).includes(o.id);
              const mine = picked?.[q.id]?.includes(o.id) ?? false;
              return (
                <li key={o.id} className={`flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border px-3 py-2 text-sm ${right ? "border-green-700 dark:border-green-400" : "border-border"}`}>
                  <span className="min-w-0 flex-1 whitespace-pre-line">{o.text}</span>
                  {mine && <span className="text-xs text-muted-foreground">Your answer</span>}
                  {right && (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-green-700 dark:text-green-400">
                      <Check aria-hidden className="size-3.5" />
                      Correct answer
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </li>
      ))}
    </ol>
  );
}

/**
 * A quiz lesson. The learner answers every question, submits, and sees the score and pass state exactly as the API scored them. Right
 * answers appear only when the API sends them, which it does once the learner has a passing attempt.
 */
export function QuizView({ quizId, lessonId, slug }: { quizId: string; lessonId: string; slug: string }) {
  const quiz = useQuiz(quizId);
  const queryClient = useQueryClient();
  const [answers, setAnswers] = useState<Answers>({});
  const [result, setResult] = useState<{ attempt: QuizAttempt; waitSec: number } | null>(null);

  const attempt = useMutation({
    mutationFn: async (questions: QuizQuestion[]): Promise<QuizAttempt> =>
      unwrap(
        await api.POST("/v1/learn/quizzes/{id}/attempts", {
          params: { path: { id: quizId } },
          body: { answers: questions.map((q) => ({ questionId: q.id, optionIds: answers[q.id] ?? [] })) },
        }),
      ),
    onSuccess: (attemptResult) => {
      const waitSec = Math.max(0, Math.ceil((Date.parse(attemptResult.nextAttemptAt) - Date.now()) / 1000));
      setResult({ attempt: attemptResult, waitSec: Number.isFinite(waitSec) ? waitSec : 0 });
      if (attemptResult.passed) {
        // Passing completes the lesson and may finish the course: every list that shows progress is read again.
        void queryClient.invalidateQueries({ queryKey: learnKeys.list });
        void queryClient.invalidateQueries({ queryKey: learnKeys.course(slug) });
        void queryClient.invalidateQueries({ queryKey: learnKeys.lesson(lessonId) });
        void queryClient.invalidateQueries({ queryKey: quizKey(quizId) });
      }
    },
  });

  if (quiz.isPending) return <Loading label="Loading the quiz" />;
  if (quiz.isError) return <ErrorState error={quiz.error} onRetry={() => void quiz.refetch()} />;
  const { questions, passPct } = quiz.data;

  if (result?.attempt.passed) {
    return (
      <div className="flex flex-col gap-6">
        <QuizResult scorePct={result.attempt.scorePct} passPct={result.attempt.passPct} passed />
        {result.attempt.correct && <Review questions={questions} correct={result.attempt.correct} picked={answers} />}
      </div>
    );
  }

  if (quiz.data.passed && !result) {
    const correct = Object.fromEntries(questions.map((q) => [q.id, q.correct ?? []]));
    return (
      <div className="flex flex-col gap-6">
        <p role="status" className="rounded-xl border border-border p-4 font-display text-lg font-bold">
          You passed this quiz.
        </p>
        <Review questions={questions} correct={correct} />
      </div>
    );
  }

  if (result) {
    return (
      <QuizResult
        scorePct={result.attempt.scorePct}
        passPct={result.attempt.passPct}
        passed={result.attempt.passed}
        waitSec={result.waitSec}
        onRetry={() => {
          attempt.reset();
          setResult(null);
        }}
      />
    );
  }

  const complete = questions.length > 0 && questions.every((q) => (answers[q.id]?.length ?? 0) > 0);
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault();
        if (complete && !attempt.isPending) attempt.mutate(questions);
      }}
    >
      <p className="text-sm text-muted-foreground">Answer every question. You need {passPct}% to pass.</p>
      <Questions questions={questions} answers={answers} onChange={(id, optionIds) => setAnswers((a) => ({ ...a, [id]: optionIds }))} />
      {attempt.isError && (
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(attempt.error)}
        </p>
      )}
      <Button type="submit" className="h-11 self-start" disabled={!complete || attempt.isPending}>
        {attempt.isPending ? "Submitting" : "Submit answers"}
      </Button>
    </form>
  );
}
