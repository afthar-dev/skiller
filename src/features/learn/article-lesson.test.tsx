import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { POST: (...a: unknown[]) => post(...a) } };
});

import { ArticleLesson } from "./article-lesson";
import type { LessonContent } from "./types";

const lesson = (over: Partial<LessonContent> = {}): LessonContent => ({
  id: "l1",
  courseId: "c1",
  courseSlug: "intro",
  sectionId: "s1",
  title: "Start here",
  type: "ARTICLE",
  position: 1,
  durationSec: null,
  isFreePreview: false,
  isRequired: true,
  articleBody: "Hello **world**",
  videoAssetId: null,
  quizId: null,
  resource: null,
  access: "ENROLLED",
  canTrackProgress: true,
  progress: { positionSec: 0, completed: false },
  ...over,
});

const renderLesson = (ui: ReactElement) =>
  render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(() => post.mockReset());

describe("ArticleLesson", () => {
  it("renders the article as markdown", () => {
    renderLesson(<ArticleLesson lesson={lesson()} />);
    expect(screen.getByText("world").tagName).toBe("STRONG");
  });

  it("renders a javascript: link inert and keeps raw html as text", () => {
    renderLesson(
      <ArticleLesson
        lesson={lesson({ articleBody: "[click me](javascript:alert(1)) and [fine](https://example.com) <img src=x onerror=alert(1)>" })}
      />,
    );
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
    expect(screen.getByRole("link", { name: "fine" })).toHaveAttribute("href", "https://example.com");
    expect(screen.getByText(/click me/)).toBeInTheDocument();
    expect(document.querySelector("img")).toBeNull();
  });

  it("shows Mark complete for an article and sends the completion", async () => {
    post.mockResolvedValue({ data: { positionSec: 0, watchedSec: 0, completed: true, courseProgressPct: 50 }, response: { status: 200 } });
    renderLesson(<ArticleLesson lesson={lesson()} />);
    await userEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/learn/lessons/{id}/complete", { params: { path: { id: "l1" } } }));
  });

  it("shows no Mark complete for a video lesson", () => {
    renderLesson(<ArticleLesson lesson={lesson({ type: "VIDEO", videoAssetId: "a1" })} />);
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
  });

  it("shows no Mark complete for a quiz lesson, where passing completes it", () => {
    renderLesson(<ArticleLesson lesson={lesson({ type: "QUIZ", quizId: "q1", articleBody: null })} />);
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
  });

  it("shows no button when progress is not tracked, and Completed once done", () => {
    const { unmount } = renderLesson(<ArticleLesson lesson={lesson({ canTrackProgress: false, access: "PREVIEW" })} />);
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
    unmount();
    renderLesson(<ArticleLesson lesson={lesson({ progress: { positionSec: 0, completed: true } })} />);
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
    expect(screen.getByText("Completed")).toBeInTheDocument();
  });

  it("shows the API's reason when completing fails", async () => {
    post.mockResolvedValue({ error: { error: { code: "RATE_LIMITED", message: "m", details: null } }, response: { status: 429 } });
    renderLesson(<ArticleLesson lesson={lesson()} />);
    await userEvent.click(screen.getByRole("button", { name: "Mark complete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/too many attempts/i);
  });
});
