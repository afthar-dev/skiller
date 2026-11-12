import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

import { QuizEditor } from "./quiz-editor";
import { fail, ok, renderWithClient, wire } from "@/test/studio-support";

const QUIZ = "/v1/studio/courses/{id}/lessons/{lessonId}/quiz";

const saved = () => ({
  id: "qz1",
  lessonId: "l4",
  passPct: 70,
  questions: [
    {
      id: "qa",
      prompt: "Pick the primes",
      kind: "MULTIPLE" as const,
      position: 0,
      options: [
        { id: "o1", text: "2", isCorrect: true },
        { id: "o2", text: "4", isCorrect: false },
        { id: "o3", text: "5", isCorrect: true },
      ],
    },
    {
      id: "qb",
      prompt: "Which is red?",
      kind: "SINGLE" as const,
      position: 1,
      options: [
        { id: "p1", text: "Blue", isCorrect: false },
        { id: "p2", text: "Red", isCorrect: true },
      ],
    },
  ],
});

beforeEach(() => {
  wire(api, {});
});

describe("QuizEditor", () => {
  it("keeps question and option ids when saving, and sends the correct marks", async () => {
    wire(api, { [`GET ${QUIZ}`]: () => ok(saved()), [`PUT ${QUIZ}`]: (o) => ok({ ...saved(), ...(o.body as object) }) });
    renderWithClient(<QuizEditor courseId="c1" lessonId="l4" readOnly={false} />);
    // Question 2 is single choice: choosing Blue replaces Red as the correct answer.
    await userEvent.click(await screen.findByLabelText("Option 1 of question 2 is correct"));
    expect(screen.getByLabelText("Option 2 of question 2 is correct")).not.toBeChecked();
    // Question 1 is multiple choice: unchecking 2 leaves 5.
    await userEvent.click(screen.getByLabelText("Option 1 of question 1 is correct"));
    await userEvent.click(screen.getByRole("button", { name: "Save quiz" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalled());
    expect(api.PUT.mock.calls[0][1]).toEqual({
      params: { path: { id: "c1", lessonId: "l4" } },
      body: {
        passPct: 70,
        questions: [
          {
            id: "qa",
            prompt: "Pick the primes",
            kind: "MULTIPLE",
            options: [
              { id: "o1", text: "2", isCorrect: false },
              { id: "o2", text: "4", isCorrect: false },
              { id: "o3", text: "5", isCorrect: true },
            ],
          },
          {
            id: "qb",
            prompt: "Which is red?",
            kind: "SINGLE",
            options: [
              { id: "p1", text: "Blue", isCorrect: true },
              { id: "p2", text: "Red", isCorrect: false },
            ],
          },
        ],
      },
    });
    expect(await screen.findByText("Quiz saved")).toBeInTheDocument();
  });

  it("sends new questions and options without ids, and uses the returned ids afterwards", async () => {
    let puts = 0;
    wire(api, {
      [`GET ${QUIZ}`]: () => fail(404, "QUIZ_NOT_FOUND"),
      [`PUT ${QUIZ}`]: () =>
        ++puts === 1
          ? ok({ id: "qz9", lessonId: "l4", passPct: 60, questions: [{ id: "n1", prompt: "Is it?", kind: "SINGLE", position: 0, options: [{ id: "x1", text: "Yes", isCorrect: true }, { id: "x2", text: "No", isCorrect: false }] }] })
          : ok(saved()),
    });
    renderWithClient(<QuizEditor courseId="c1" lessonId="l4" readOnly={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Add question" }));
    await userEvent.type(screen.getByLabelText("Question 1"), "Is it?");
    await userEvent.type(screen.getByLabelText("Option 1 of question 1"), "Yes");
    await userEvent.type(screen.getByLabelText("Option 2 of question 1"), "No");
    await userEvent.click(screen.getByLabelText("Option 1 of question 1 is correct"));
    const pass = screen.getByLabelText("Pass mark (%)");
    await userEvent.clear(pass);
    await userEvent.type(pass, "60");
    await userEvent.click(screen.getByRole("button", { name: "Save quiz" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(1));
    expect(api.PUT.mock.calls[0][1].body).toEqual({
      passPct: 60,
      questions: [{ prompt: "Is it?", kind: "SINGLE", options: [{ text: "Yes", isCorrect: true }, { text: "No", isCorrect: false }] }],
    });
    await screen.findByText("Quiz saved");
    // Edit again: the second save names the ids the first one returned.
    await userEvent.click(screen.getByLabelText("Option 2 of question 1 is correct"));
    await userEvent.click(screen.getByRole("button", { name: "Save quiz" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(2));
    expect(api.PUT.mock.calls[1][1].body.questions[0]).toMatchObject({ id: "n1", options: [{ id: "x1", isCorrect: false }, { id: "x2", isCorrect: true }] });
  });

  it("says what is wrong before sending anything", async () => {
    wire(api, { [`GET ${QUIZ}`]: () => fail(404, "QUIZ_NOT_FOUND") });
    renderWithClient(<QuizEditor courseId="c1" lessonId="l4" readOnly={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Add question" }));
    await userEvent.click(screen.getByRole("button", { name: "Save quiz" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Question 1 has no text.");
    expect(alert).toHaveTextContent("Question 1 has an empty option.");
    expect(alert).toHaveTextContent("Question 1 needs a correct answer.");
    expect(api.PUT).not.toHaveBeenCalled();
  });

  it("shows the API's reason when the save is refused", async () => {
    wire(api, { [`GET ${QUIZ}`]: () => ok(saved()), [`PUT ${QUIZ}`]: () => fail(409, "COURSE_IN_REVIEW") });
    renderWithClient(<QuizEditor courseId="c1" lessonId="l4" readOnly={false} />);
    await userEvent.click(await screen.findByRole("button", { name: "Save quiz" }));
    expect(await screen.findByText(/in review and cannot be edited/i)).toBeInTheDocument();
  });

  it("cannot be edited when read-only", async () => {
    wire(api, { [`GET ${QUIZ}`]: () => ok(saved()) });
    renderWithClient(<QuizEditor courseId="c1" lessonId="l4" readOnly />);
    expect(await screen.findByLabelText("Option 1 of question 1")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Save quiz" })).toBeDisabled();
  });
});
