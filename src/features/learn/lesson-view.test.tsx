import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: vi.fn() } };
});
vi.mock("./video-player", () => ({
  VideoPlayer: (props: { startAt: number; onProgress?: (r: unknown) => void }) => (
    <div data-testid="player" data-start-at={props.startAt}>
      <button onClick={() => props.onProgress?.({ positionSec: 390, watchedSec: 390, completed: false, courseProgressPct: 10 })}>heartbeat</button>
    </div>
  ),
  resumePosition: (positionSec: number) => positionSec,
}));

import { LessonView } from "./lesson-view";

const failure = (status: number, code: string) => ({ error: { error: { code, message: "m", details: null } }, response: { status } });
const ok = (data: unknown) => ({ data, response: { status: 200 } });
const lessonBody = {
  id: "l2",
  courseId: "c1",
  courseSlug: "intro",
  sectionId: "s1",
  title: "Second",
  type: "ARTICLE",
  position: 2,
  durationSec: null,
  isFreePreview: false,
  isRequired: true,
  articleBody: "Text",
  videoAssetId: null,
  quizId: null,
  resource: null,
  access: "ENROLLED",
  canTrackProgress: true,
  progress: { positionSec: 0, completed: false },
};
const tree = {
  course: { id: "c1", slug: "intro", title: "Intro", status: "PUBLISHED", progressPct: 0, completedAt: null },
  access: "ENROLLED",
  sections: [
    {
      id: "s1",
      title: "One",
      position: 1,
      lessons: [
        { id: "l1", title: "First", type: "ARTICLE", position: 1, durationSec: null, isFreePreview: false, isRequired: true, completed: true, positionSec: 0 },
        { id: "l2", title: "Second", type: "ARTICLE", position: 2, durationSec: null, isFreePreview: false, isRequired: true, completed: false, positionSec: 0 },
        { id: "l3", title: "Third", type: "VIDEO", position: 3, durationSec: 60, isFreePreview: false, isRequired: true, completed: false, positionSec: 0 },
      ],
    },
  ],
};

const renderView = (props: { preview?: boolean; visitor?: boolean } = {}) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <LessonView slug="intro" lessonId="l2" {...props} />
    </QueryClientProvider>,
  );

beforeEach(() => get.mockReset());

describe("LessonView resume position", () => {
  it("comes back to a video at the position the last heartbeat reported, not the one from the first load", async () => {
    get.mockImplementation(async (path: string) =>
      path === "/v1/learn/lessons/{id}" ? ok({ ...lessonBody, type: "VIDEO", videoAssetId: "a1", durationSec: 600, progress: { positionSec: 0, completed: false } }) : path === "/v1/learn/lessons/{id}/questions" ? ok({ items: [], nextCursor: null }) : ok(tree),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const view = () => (
      <QueryClientProvider client={client}>
        <LessonView slug="intro" lessonId="l2" />
      </QueryClientProvider>
    );
    const first = render(view());
    expect((await screen.findByTestId("player")).dataset.startAt).toBe("0");
    await userEvent.click(screen.getByRole("button", { name: "heartbeat" }));
    first.unmount();
    render(view());
    expect((await screen.findByTestId("player")).dataset.startAt).toBe("390");
  });
});

describe("LessonView background refetch", () => {
  it("keeps the open lesson on screen when a later refetch fails", async () => {
    let fail = false;
    get.mockImplementation(async (path: string) =>
      fail ? failure(500, "INTERNAL") : path === "/v1/learn/lessons/{id}" ? ok(lessonBody) : path === "/v1/learn/lessons/{id}/questions" ? ok({ items: [], nextCursor: null }) : ok(tree),
    );
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <LessonView slug="intro" lessonId="l2" />
      </QueryClientProvider>,
    );
    expect(await screen.findByRole("heading", { name: "Second" })).toBeInTheDocument();
    fail = true;
    await act(async () => {
      await client.invalidateQueries({ queryKey: ["me", "learning"] });
    });
    expect(screen.getByRole("heading", { name: "Second" })).toBeInTheDocument();
  });
});

describe("LessonView", () => {
  it.each([
    [403, "COURSE_NOT_ENROLLED"],
    [404, "LESSON_NOT_FOUND"],
  ])("shows NoAccess with a link to the course page on a %i", async (status, code) => {
    get.mockImplementation(async (path: string) => (path === "/v1/learn/lessons/{id}" ? failure(status, code) : failure(status, code)));
    renderView();
    expect(await screen.findByText(/don't have access/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the course page" })).toHaveAttribute("href", "/courses/intro");
  });

  it("asks a visitor to sign in when a lesson that is not a free preview answers 401, and comes back to it afterwards", async () => {
    get.mockResolvedValue(failure(401, "UNAUTHENTICATED"));
    renderView({ preview: true });
    expect(await screen.findByRole("heading", { name: "Sign in to open this lesson" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/sign-in?next=%2Fcourses%2Fintro%2Fpreview%2Fl2");
  });

  it("asks a visitor to sign in when the API refuses a lesson that is not a free preview with 403", async () => {
    get.mockResolvedValue(failure(403, "COURSE_NOT_ENROLLED"));
    renderView({ preview: true, visitor: true });
    expect(await screen.findByRole("heading", { name: "Sign in to open this lesson" })).toBeInTheDocument();
  });

  it("shows an error with Retry for a server failure", async () => {
    get.mockResolvedValue(failure(500, "INTERNAL"));
    renderView();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows the lesson with previous and next links from the course outline", async () => {
    get.mockImplementation(async (path: string) => (path === "/v1/learn/lessons/{id}" ? ok(lessonBody) : path === "/v1/learn/lessons/{id}/questions" ? ok({ items: [], nextCursor: null }) : ok(tree)));
    renderView();
    expect(await screen.findByRole("heading", { name: "Second" })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /Previous lesson: First/ })).toHaveAttribute("href", "/learn/intro/lessons/l1");
    expect(screen.getByRole("link", { name: /Next lesson: Third/ })).toHaveAttribute("href", "/learn/intro/lessons/l3");
  });

  it("shows no outline links and no Mark complete in a preview", async () => {
    get.mockImplementation(async (path: string) =>
      path === "/v1/learn/lessons/{id}" ? ok({ ...lessonBody, access: "PREVIEW", canTrackProgress: false, isFreePreview: true }) : failure(403, "COURSE_NOT_ENROLLED"),
    );
    renderView({ preview: true });
    expect(await screen.findByRole("heading", { name: "Second" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Next lesson/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Mark complete" })).not.toBeInTheDocument();
    // A visitor has no right to the course outline, so a preview never asks for it.
    expect(get).not.toHaveBeenCalledWith("/v1/learn/courses/{slug}", expect.anything());
  });
});
