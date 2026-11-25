import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const put = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), PUT: (...a: unknown[]) => put(...a) } };
});
const session = vi.hoisted(() => ({ status: "signedIn", error: undefined as unknown, retry: vi.fn() }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: session.status, error: session.error, retry: session.retry }) }));

const refresh = vi.hoisted(() => vi.fn<(slug: string) => Promise<void>>());
vi.mock("./refresh-course", () => ({ refreshCoursePage: (slug: string) => refresh(slug) }));

import { ReviewForm } from "./review-form";

const ok = (data: unknown, status = 200) => ({ data, response: { status } });
const failure = (status: number, code: string) => ({ error: { error: { code, message: "m", details: null } }, response: { status } });
const learnCourse = (access: string) => ok({ course: { id: "c1", slug: "intro", title: "Intro", status: "PUBLISHED", progressPct: 10, completedAt: null }, access, sections: [] });
const mine = (over: Record<string, unknown> = {}) =>
  ok({ id: "r1", courseId: "c1", rating: 4, body: "Solid course", createdAt: "2026-11-01T00:00:00.000Z", updatedAt: "2026-11-01T00:00:00.000Z", reply: null, repliedAt: null, hidden: false, ...over });

function serve({ access = learnCourse("ENROLLED") as unknown, review = failure(404, "REVIEW_NOT_FOUND") as unknown } = {}) {
  get.mockImplementation(async (path: string) => (path === "/v1/learn/courses/{slug}" ? access : review));
}
const renderForm = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}>
      <ReviewForm slug="intro" />
    </QueryClientProvider>,
  );

beforeEach(() => {
  get.mockReset();
  put.mockReset();
  refresh.mockReset();
  refresh.mockResolvedValue(undefined);
  session.status = "signedIn";
  session.error = undefined;
  session.retry.mockReset();
});

describe("ReviewForm", () => {
  it("shows the error with a retry when the session restore failed", async () => {
    session.status = "loading";
    session.error = new TypeError("Failed to fetch");
    renderForm();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(session.retry).toHaveBeenCalledTimes(1);
  });

  it("needs a rating from 1 to 5 before it sends anything", async () => {
    serve();
    renderForm();
    const send = await screen.findByRole("button", { name: "Post review" });
    await userEvent.click(send);
    expect(await screen.findByRole("alert")).toHaveTextContent(/choose a rating/i);
    expect(put).not.toHaveBeenCalled();
  });

  it("sends the rating and the text, and null for an empty text", async () => {
    serve();
    put.mockResolvedValue(mine());
    renderForm();
    await userEvent.click(await screen.findByRole("radio", { name: "4 stars" }));
    await userEvent.type(screen.getByLabelText("Your review (optional)"), "Great <b>course</b>");
    await userEvent.click(screen.getByRole("button", { name: "Post review" }));
    await waitFor(() =>
      expect(put).toHaveBeenCalledWith("/v1/courses/{slug}/reviews/mine", { params: { path: { slug: "intro" } }, body: { rating: 4, body: "Great <b>course</b>" } }),
    );
    expect(await screen.findByText(/review is saved/i)).toBeInTheDocument();

    put.mockClear();
    await userEvent.clear(screen.getByLabelText("Your review (optional)"));
    await userEvent.click(screen.getByRole("button", { name: "Update review" }));
    await waitFor(() => expect(put).toHaveBeenCalledWith("/v1/courses/{slug}/reviews/mine", { params: { path: { slug: "intro" } }, body: { rating: 4, body: null } }));
  });

  it("keeps the text to 2000 characters", async () => {
    serve();
    renderForm();
    const box = await screen.findByLabelText("Your review (optional)");
    await userEvent.click(box);
    await userEvent.paste("x".repeat(2001));
    expect(screen.getByText("2001 / 2000")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Post review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/2000 characters/i);
    expect(put).not.toHaveBeenCalled();
  });

  it("counts UTF-16 units like the API, so 1001 emoji (2002 units) are refused here", async () => {
    serve();
    renderForm();
    const box = await screen.findByLabelText("Your review (optional)");
    await userEvent.click(box);
    await userEvent.paste("😀".repeat(1001));
    expect(screen.getByText("2002 / 2000")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "5 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Post review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/2000 characters/i);
    expect(put).not.toHaveBeenCalled();
  });

  it("shows an existing review for editing, with the creator's reply as text", async () => {
    serve({ review: mine({ reply: "Thanks for <i>the kind</i> words", hidden: true }) });
    const { container } = renderForm();
    expect(await screen.findByRole("radio", { name: "4 stars" })).toBeChecked();
    expect(screen.getByLabelText("Your review (optional)")).toHaveValue("Solid course");
    expect(screen.getByRole("button", { name: "Update review" })).toBeInTheDocument();
    expect(screen.getByText("Thanks for <i>the kind</i> words")).toBeInTheDocument();
    expect(container.querySelector("i")).toBeNull();
    expect(screen.getByText(/hidden from the course page/i)).toBeInTheDocument();
  });

  it("shows the API's reason when the review is refused", async () => {
    serve();
    put.mockResolvedValue(failure(403, "REVIEW_NOT_ALLOWED"));
    renderForm();
    await userEvent.click(await screen.findByRole("radio", { name: "3 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Post review" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/only enrolled learners/i);
  });

  it("renders nothing for a learner who is not enrolled, for the author and for a visitor", async () => {
    serve({ access: failure(403, "COURSE_NOT_ENROLLED") });
    const { container, unmount } = renderForm();
    await waitFor(() => expect(get).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
    unmount();

    serve({ access: learnCourse("AUTHOR") });
    const author = renderForm();
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    expect(author.container).toBeEmptyDOMElement();
    author.unmount();

    get.mockClear();
    session.status = "signedOut";
    const visitor = renderForm();
    expect(visitor.container).toBeEmptyDOMElement();
    expect(get).not.toHaveBeenCalled();
  });

  it("expires the course page's cache as soon as a review is posted or changed", async () => {
    serve();
    put.mockResolvedValue(mine());
    renderForm();
    await userEvent.click(await screen.findByRole("radio", { name: "4 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Post review" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledWith("intro"));
    await userEvent.click(screen.getByRole("button", { name: "Update review" }));
    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(2));
  });

  it("still confirms the save when the cache could not be expired", async () => {
    serve();
    put.mockResolvedValue(mine());
    refresh.mockRejectedValue(new Error("boom"));
    renderForm();
    await userEvent.click(await screen.findByRole("radio", { name: "4 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Post review" }));
    expect(await screen.findByText(/review is saved/i)).toBeInTheDocument();
  });

  it("does not expire anything when the review is refused", async () => {
    serve();
    put.mockResolvedValue(failure(403, "REVIEW_NOT_ALLOWED"));
    renderForm();
    await userEvent.click(await screen.findByRole("radio", { name: "3 stars" }));
    await userEvent.click(screen.getByRole("button", { name: "Post review" }));
    await screen.findByRole("alert");
    expect(refresh).not.toHaveBeenCalled();
  });
});
