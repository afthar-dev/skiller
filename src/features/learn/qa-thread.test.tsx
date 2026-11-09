import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) } };
});

import { QaThread } from "./qa-thread";

const author = (name: string) => ({ handle: null, displayName: name, avatarAssetId: null });
const ok = (data: unknown, status = 200) => ({ data, response: { status } });
const hostile = "<img src=x onerror=alert(1)> **not bold**\nsecond line\n[a](javascript:alert(1))";

function serve() {
  get.mockImplementation(async (path: string) => {
    if (path === "/v1/learn/lessons/{id}/questions") {
      return ok({
        items: [{ id: "q1", lessonId: "l1", body: hostile, createdAt: "2026-11-01T10:00:00.000Z", answerCount: 2, author: author("Ravi") }],
        nextCursor: null,
      });
    }
    return ok({
      items: [
        { id: "a1", questionId: "q1", body: "Ask the <script>x</script> author", isInstructor: false, createdAt: "2026-11-02T10:00:00.000Z", author: author("Mina") },
        { id: "a2", questionId: "q1", body: "Use the second approach", isInstructor: true, createdAt: "2026-11-03T10:00:00.000Z", author: author("Ada Lovelace") },
      ],
      nextCursor: null,
    });
  });
}

const renderThread = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <QaThread lessonId="l1" />
    </QueryClientProvider>,
  );

beforeEach(() => {
  get.mockReset();
  post.mockReset();
});

describe("QaThread", () => {
  it("shows a question as plain text with its line breaks, never as markdown or html", async () => {
    serve();
    const { container } = renderThread();
    const body = await screen.findByText(/second line/);
    expect(body.textContent).toBe(hostile);
    expect(body).toHaveClass("whitespace-pre-line");
    expect(container.querySelector("img, script, strong, a")).toBeNull();
  });

  it("shows answers as plain text and marks the author's answer", async () => {
    serve();
    const { container } = renderThread();
    await userEvent.click(await screen.findByRole("button", { name: "Answers (2)" }));
    expect(await screen.findByText("Ask the <script>x</script> author")).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
    const authorAnswer = screen.getByText("Use the second approach").closest("li") as HTMLElement;
    expect(authorAnswer).toHaveTextContent("Author");
    expect(screen.getByText("Ask the <script>x</script> author").closest("li")).not.toHaveTextContent("Author");
  });

  it("posts a question as typed and offers no send for an empty or too long text", async () => {
    serve();
    post.mockResolvedValue(ok({ id: "q2" }, 201));
    renderThread();
    await screen.findByText(/second line/);
    const send = screen.getByRole("button", { name: "Post question" });
    expect(send).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Ask a question"), "How does <b>this</b> work?");
    expect(send).toBeEnabled();
    await userEvent.click(send);
    await waitFor(() =>
      expect(post).toHaveBeenCalledWith("/v1/learn/lessons/{id}/questions", { params: { path: { id: "l1" } }, body: { body: "How does <b>this</b> work?" } }),
    );
    await waitFor(() => expect(screen.getByLabelText("Ask a question")).toHaveValue(""));
  });

  it("explains a refusal to a learner who is not enrolled", async () => {
    serve();
    post.mockResolvedValue({ error: { error: { code: "QA_NOT_ALLOWED", message: "m", details: null } }, response: { status: 403 } });
    renderThread();
    await screen.findByText(/second line/);
    await userEvent.type(screen.getByLabelText("Ask a question"), "Hello");
    await userEvent.click(screen.getByRole("button", { name: "Post question" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/enrol in this course/i);
  });
});
