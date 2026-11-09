"use client";

import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { api, unwrap } from "@/lib/api";
import { ANSWER_MAX, AskQuestion, TextPost } from "./ask-question";
import type { Answer, Question } from "./types";

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

const qaKey = (lessonId: string) => ["me", "learning", "qa", lessonId] as const;
const answersKey = (questionId: string) => ["me", "learning", "answers", questionId] as const;

/** Text from a person, shown as text: React escapes it, `whitespace-pre-line` keeps their line breaks. It is never Markdown or HTML. */
function PlainText({ children }: { children: string }) {
  return <p className="text-sm break-words whitespace-pre-line">{children}</p>;
}

function Byline({ name, at, instructor }: { name: string; at: string; instructor?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="text-sm font-semibold">{name}</span>
      {instructor && <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">Author</span>}
      <time dateTime={at} className="text-xs text-muted-foreground">
        {dateOf(at)}
      </time>
    </div>
  );
}

function Answers({ question }: { question: Question }) {
  const queryClient = useQueryClient();
  const answers = useInfiniteQuery({
    queryKey: answersKey(question.id),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      unwrap(await api.GET("/v1/learn/questions/{id}/answers", { params: { path: { id: question.id }, query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });

  return (
    <div className="mt-2 flex flex-col gap-3 border-l-2 border-border pl-3">
      {answers.isPending && <Loading label="Loading answers" />}
      {answers.isError && <ErrorState error={answers.error} onRetry={() => void answers.refetch()} />}
      {answers.data && (
        <ul className="flex flex-col gap-3">
          {answers.data.pages
            .flatMap((p) => p.items)
            .map((a: Answer) => (
              <li key={a.id} className="flex flex-col gap-1">
                <Byline name={a.author.displayName} at={a.createdAt} instructor={a.isInstructor} />
                <PlainText>{a.body}</PlainText>
              </li>
            ))}
        </ul>
      )}
      {answers.hasNextPage && (
        <Button variant="outline" size="sm" className="self-start" disabled={answers.isFetchingNextPage} onClick={() => void answers.fetchNextPage()}>
          {answers.isFetchingNextPage ? "Loading" : "Show more answers"}
        </Button>
      )}
      <TextPost
        label="Write an answer"
        submitLabel="Post answer"
        max={ANSWER_MAX}
        rows={2}
        send={async (body) => unwrap(await api.POST("/v1/learn/questions/{id}/answers", { params: { path: { id: question.id } }, body: { body } }))}
        onSent={() => {
          void queryClient.invalidateQueries({ queryKey: answersKey(question.id) });
          void queryClient.invalidateQueries({ queryKey: qaKey(question.lessonId) });
        }}
      />
    </div>
  );
}

function QuestionItem({ question }: { question: Question }) {
  const [open, setOpen] = useState(false);
  return (
    <li className="flex flex-col gap-2 py-4">
      <Byline name={question.author.displayName} at={question.createdAt} />
      <PlainText>{question.body}</PlainText>
      <Button variant="ghost" size="sm" className="self-start" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? "Hide answers" : `Answers (${question.answerCount})`}
      </Button>
      {open && <Answers question={question} />}
    </li>
  );
}

/** Questions and answers on one lesson, newest first. Learners ask; the author's answers carry an "Author" mark. */
export function QaThread({ lessonId }: { lessonId: string }) {
  const queryClient = useQueryClient();
  const questions = useInfiniteQuery({
    queryKey: qaKey(lessonId),
    initialPageParam: undefined as string | undefined,
    queryFn: async ({ pageParam }) =>
      unwrap(await api.GET("/v1/learn/lessons/{id}/questions", { params: { path: { id: lessonId }, query: { limit: 20, ...(pageParam ? { cursor: pageParam } : {}) } } })),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const items = questions.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section aria-labelledby="qa-heading" className="flex flex-col gap-4 border-t border-border pt-6">
      <h2 id="qa-heading" className="font-display text-lg font-bold">
        Questions
      </h2>
      <AskQuestion
        send={async (body) => unwrap(await api.POST("/v1/learn/lessons/{id}/questions", { params: { path: { id: lessonId } }, body: { body } }))}
        onSent={() => void queryClient.invalidateQueries({ queryKey: qaKey(lessonId) })}
      />
      {questions.isPending && <Loading label="Loading questions" />}
      {questions.isError && <ErrorState error={questions.error} onRetry={() => void questions.refetch()} />}
      {questions.data && items.length === 0 && <p className="text-sm text-muted-foreground">No questions yet. Be the first to ask.</p>}
      {items.length > 0 && (
        <ul className="divide-y divide-border">
          {items.map((q) => (
            <QuestionItem key={q.id} question={q} />
          ))}
        </ul>
      )}
      {questions.hasNextPage && (
        <Button variant="outline" className="h-11 self-start" disabled={questions.isFetchingNextPage} onClick={() => void questions.fetchNextPage()}>
          {questions.isFetchingNextPage ? "Loading" : "Show more questions"}
        </Button>
      )}
    </section>
  );
}
