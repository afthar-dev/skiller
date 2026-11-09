import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) } };
});

import { QuizView } from "./quiz-view";

const quiz = (over: Record<string, unknown> = {}) => ({
  id: "q1",
  lessonId: "l1",
  courseSlug: "intro",
  passPct: 70,
  passed: false,
  nextAttemptAt: null,
  questions: [
    {
      id: "a",
      prompt: "Which colour is <b>red</b>?",
      kind: "SINGLE",
      options: [
        { id: "a1", text: "Blue" },
        { id: "a2", text: "Red" },
      ],
    },
    {
      id: "b",
      prompt: "Pick the primes",
      kind: "MULTIPLE",
      options: [
        { id: "b1", text: "2" },
        { id: "b2", text: "4" },
        { id: "b3", text: "5" },
      ],
    },
  ],
  ...over,
});
const ok = (data: unknown, status = 200) => ({ data, response: { status } });
const failure = (status: number, code: string, details: unknown = null) => ({ error: { error: { code, message: "m", details } }, response: { status } });

function renderQuiz() {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <QuizView quizId="q1" lessonId="l1" slug="intro" />
    </QueryClientProvider>,
  );
}
const submit = () => screen.getByRole("button", { name: "Submit answers" });

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe("QuizView", () => {
  it("keeps Submit disabled until every question has an answer", async () => {
    get.mockResolvedValue(ok(quiz()));
    renderQuiz();
    await screen.findByText("Pick the primes");
    expect(submit()).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: "Red" }));
    expect(submit()).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: "2" }));
    expect(submit()).toBeEnabled();
    await userEvent.click(screen.getByRole("checkbox", { name: "2" }));
    expect(submit()).toBeDisabled();
  });

  it("renders a prompt as text, never as html", async () => {
    get.mockResolvedValue(ok(quiz()));
    renderQuiz();
    expect(await screen.findByText("Which colour is <b>red</b>?")).toBeInTheDocument();
    expect(document.querySelector("b")).toBeNull();
  });

  it("sends the chosen options per question and shows the score and the pass state from the API", async () => {
    get.mockResolvedValue(ok(quiz()));
    post.mockResolvedValue(ok({ attemptId: "t1", scorePct: 50, passed: false, passPct: 70, nextAttemptAt: new Date(Date.now() + 60_000).toISOString() }, 201));
    renderQuiz();
    await screen.findByText("Pick the primes");
    await userEvent.click(screen.getByRole("radio", { name: "Blue" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "2" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "5" }));
    await userEvent.click(submit());

    expect(post).toHaveBeenCalledWith("/v1/learn/quizzes/{id}/attempts", {
      params: { path: { id: "q1" } },
      body: { answers: [{ questionId: "a", optionIds: ["a1"] }, { questionId: "b", optionIds: ["b1", "b3"] }] },
    });
    const result = await screen.findByRole("status");
    expect(result).toHaveTextContent("50%");
    expect(result).toHaveTextContent(/not passed/i);
    expect(result).toHaveTextContent("70%");
    // A failed attempt reveals nothing about the right answers.
    expect(screen.queryByText("Correct answer")).not.toBeInTheDocument();
  });

  it("marks the right answers when the API includes them after a pass", async () => {
    get.mockResolvedValue(ok(quiz()));
    post.mockResolvedValue(
      ok({ attemptId: "t1", scorePct: 100, passed: true, passPct: 70, nextAttemptAt: new Date(Date.now() + 60_000).toISOString(), correct: { a: ["a2"], b: ["b1", "b3"] } }, 201),
    );
    renderQuiz();
    await screen.findByText("Pick the primes");
    await userEvent.click(screen.getByRole("radio", { name: "Red" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "2" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "5" }));
    await userEvent.click(submit());

    expect(await screen.findByRole("status")).toHaveTextContent(/you passed/i);
    expect(screen.getAllByText("Correct answer")).toHaveLength(3);
    const red = screen.getByText("Red").closest("li") as HTMLElement;
    expect(within(red).getByText("Correct answer")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Submit answers" })).not.toBeInTheDocument();
  });

  it("shows a passed quiz with its answers, without a form", async () => {
    get.mockResolvedValue(
      ok(quiz({ passed: true, questions: quiz().questions.map((q, i) => ({ ...q, correct: i === 0 ? ["a2"] : ["b1", "b3"] })) })),
    );
    renderQuiz();
    expect(await screen.findByText(/you passed this quiz/i)).toBeInTheDocument();
    expect(screen.getAllByText("Correct answer")).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Submit answers" })).not.toBeInTheDocument();
  });

  it("explains the wait when attempts are too close together", async () => {
    get.mockResolvedValue(ok(quiz()));
    post.mockResolvedValue(failure(429, "QUIZ_COOLDOWN", { retryAfterSec: 30 }));
    renderQuiz();
    await screen.findByText("Pick the primes");
    await userEvent.click(screen.getByRole("radio", { name: "Red" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "2" }));
    await userEvent.click(submit());
    expect(await screen.findByRole("alert")).toHaveTextContent("Wait 30 seconds before trying this quiz again.");
    await waitFor(() => expect(submit()).toBeEnabled());
  });

  it("lets the learner try again after a failed attempt, keeping the answers", async () => {
    get.mockResolvedValue(ok(quiz()));
    post.mockResolvedValue(ok({ attemptId: "t1", scorePct: 0, passed: false, passPct: 70, nextAttemptAt: new Date(Date.now() - 1000).toISOString() }, 201));
    renderQuiz();
    await screen.findByText("Pick the primes");
    await userEvent.click(screen.getByRole("radio", { name: "Blue" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "4" }));
    await userEvent.click(submit());
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect(screen.getByRole("radio", { name: "Blue" })).toBeChecked();
    expect(submit()).toBeEnabled();
  });

  it("shows NoCourseAccess-style failure as an error with Retry", async () => {
    get.mockResolvedValue(failure(500, "INTERNAL"));
    renderQuiz();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
