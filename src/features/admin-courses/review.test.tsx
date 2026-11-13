import { useQuery } from "@tanstack/react-query";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
let permissions: string[] = [];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions } }) }));
let url = "/admin/courses/review";
const push = vi.fn((next: string) => {
  url = next;
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => url.split("?")[0],
  useSearchParams: () => new URLSearchParams(url.split("?")[1] ?? ""),
}));
// The learner player is the real thing elsewhere; here it is a marker so the test checks that the preview hands it the right lesson, read-only.
vi.mock("@/features/learn", async () => {
  const { api: client, unwrap } = await import("@/lib/api");
  return {
    useLearnCourse: (slug: string) => useQuery({ queryKey: ["me", "learning", "course", slug], queryFn: async () => unwrap(await client.GET("/v1/learn/courses/{slug}", { params: { path: { slug } } })) }),
    LessonView: ({ lessonId, preview }: { lessonId: string; preview?: boolean }) => <div data-testid="lesson" data-preview={String(Boolean(preview))}>{lessonId}</div>,
  };
});

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { ReviewQueue } from "./review-queue";

const course = (over: Record<string, unknown> = {}) => ({
  id: "c1", ownerType: "USER", ownerId: "u1", slug: "intro", slugLocked: false, title: "Intro to Motion", subtitle: "Make things move", description: "Learn <b>the</b> basics.\nSecond line.", categoryId: "cat",
  level: "ALL", language: "en", tags: ["motion"], pricePaise: "49900", thumbnailAssetId: null, promoVideoAssetId: null, status: "IN_REVIEW", flaggedAt: null, flagReason: null,
  submittedAt: "2026-11-01T10:00:00.000Z", rejectionReason: null, publishedAt: null, createdById: "u1", createdAt: "x", updatedAt: "x", ratingAvg: null, ratingCount: 0, enrolmentCount: 0, ...over,
});
const learn = (status = "IN_REVIEW", id = "c1", slug = "intro", flagged = false) => ({
  course: { id, slug, title: "Intro to Motion", status, flagged, progressPct: 0, completedAt: null, thumbnailUrl: null },
  access: "REVIEW",
  sections: [{ id: "s1", title: "Basics", position: 0, lessons: [{ id: "l1", title: "Welcome", type: "VIDEO", position: 0, durationSec: 60, isFreePreview: false, isRequired: true, completed: false, positionSec: 0 }] }],
});

let queue: ReturnType<typeof course>[] = [];
let learnBody: ReturnType<typeof learn>;
function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/admin/courses/review-queue": () => ok({ items: queue, nextCursor: null }),
    "GET /v1/learn/courses/{slug}": () => ok(learnBody),
    ...extra,
  });
}

beforeEach(() => {
  url = "/admin/courses/review";
  push.mockClear();
  permissions = ["course.review"];
  queue = [course(), course({ id: "c2", slug: "other", title: "Other course" })];
  learnBody = learn();
  routes();
});

describe("course review queue", () => {
  it("lists the queue, and shows the empty state", async () => {
    const { unmount } = renderWithClient(<ReviewQueue />);
    expect(await screen.findByText("Intro to Motion")).toBeInTheDocument();
    expect(screen.getAllByText("₹499")).toHaveLength(2);
    unmount();
    queue = [];
    routes();
    renderWithClient(<ReviewQueue />);
    expect(await screen.findByText("Nothing to review")).toBeInTheDocument();
  });

  it("opens a course by putting it in the url without losing the list's page", async () => {
    url = "/admin/courses/review?cursor=c5";
    renderWithClient(<ReviewQueue />);
    await userEvent.click(await screen.findByRole("button", { name: "Open Intro to Motion" }));
    expect(push).toHaveBeenCalledWith("/admin/courses/review?cursor=c5&course=intro");
  });

  it("previews the course read-only: the author's text as text, the outline, and the lesson in the learner player", async () => {
    url = "/admin/courses/review?course=intro&lesson=l1";
    renderWithClient(<ReviewQueue />);
    const preview = await screen.findByRole("region", { name: "Preview of Intro to Motion" });
    const description = await within(preview).findByText(/Learn <b>the<\/b> basics/);
    expect(description.tagName).toBe("P");
    expect(description.querySelector("b")).toBeNull();
    expect(within(preview).getByRole("button", { name: /Welcome/ })).toHaveAttribute("aria-current", "true");
    expect(within(preview).getByTestId("lesson")).toHaveAttribute("data-preview", "true");
    expect(within(preview).getByTestId("lesson")).toHaveTextContent("l1");
    // Read only: nothing in the preview edits the course.
    expect(api.PATCH).not.toHaveBeenCalled();
    expect(api.PUT).not.toHaveBeenCalled();
  });

  it("approves after confirming and takes the course out of the queue", async () => {
    url = "/admin/courses/review?course=intro";
    routes({ "POST /v1/admin/courses/{id}/approve": () => ok(course({ status: "PUBLISHED" })) });
    renderWithClient(<ReviewQueue />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve" }));
    expect(api.POST).not.toHaveBeenCalled();
    queue = [queue[1]];
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/courses/{id}/approve", { params: { path: { id: "c1" } } }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Open Intro to Motion" })).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Open Other course" })).toBeInTheDocument();
    expect(push).toHaveBeenCalledWith("/admin/courses/review");
  });

  it("reject needs a reason and keeps the course when the API fails", async () => {
    url = "/admin/courses/review?course=intro";
    routes({ "POST /v1/admin/courses/{id}/reject": () => fail(409, "COURSE_NOT_IN_REVIEW", null, "The course is no longer in review") });
    renderWithClient(<ReviewQueue />);
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = within(screen.getByRole("dialog"));
    const confirm = dialog.getByRole("button", { name: "Reject" });
    expect(confirm).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Reason"), "Audio is unusable");
    await userEvent.click(confirm);
    expect(await dialog.findByRole("alert")).toHaveTextContent("The course is no longer in review");
    expect(api.POST).toHaveBeenCalledWith("/v1/admin/courses/{id}/reject", { params: { path: { id: "c1" } }, body: { reason: "Audio is unusable" } });
    expect(screen.getByRole("button", { name: "Open Intro to Motion", hidden: true })).toBeInTheDocument();
  });

  it("flags and unflags a published course looked up by its address, each with a reason, offering only the one the API's state allows", async () => {
    url = "/admin/courses/review?course=live";
    learnBody = learn("PUBLISHED", "c9", "live");
    routes({
      "POST /v1/admin/courses/{id}/flag": () => ((learnBody = learn("PUBLISHED", "c9", "live", true)), ok(course({ id: "c9", status: "PUBLISHED", flaggedAt: "x" }))),
      "POST /v1/admin/courses/{id}/unflag": () => ((learnBody = learn("PUBLISHED", "c9", "live", false)), ok(course({ id: "c9", status: "PUBLISHED" }))),
    });
    renderWithClient(<ReviewQueue />);
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Flag" }));
    expect(screen.queryByRole("button", { name: "Unflag" })).not.toBeInTheDocument();
    let dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Flag" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Reason"), "Copied material");
    await userEvent.click(dialog.getByRole("button", { name: "Flag" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/courses/{id}/flag", { params: { path: { id: "c9" } }, body: { reason: "Copied material" } }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await userEvent.click(await screen.findByRole("button", { name: "Unflag" }));
    expect(screen.queryByRole("button", { name: "Flag" })).not.toBeInTheDocument();
    dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Reason"), "Resolved");
    await userEvent.click(dialog.getByRole("button", { name: "Unflag" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/courses/{id}/unflag", { params: { path: { id: "c9" } }, body: { reason: "Resolved" } }));
  });

  it("says so when the address is not a course open for review", async () => {
    url = "/admin/courses/review?course=nope";
    routes({ "GET /v1/learn/courses/{slug}": () => fail(404, "COURSE_NOT_FOUND") });
    renderWithClient(<ReviewQueue />);
    expect(await screen.findByText(/No course found for “nope”/)).toBeInTheDocument();
  });

  it("hides the decision buttons without course.review", async () => {
    url = "/admin/courses/review?course=intro";
    permissions = [];
    renderWithClient(<ReviewQueue />);
    await screen.findByRole("region", { name: "Preview of Intro to Motion" });
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("shows no access when the queue answers 403", async () => {
    routes({ "GET /v1/admin/courses/review-queue": () => fail(403, "FORBIDDEN") });
    renderWithClient(<ReviewQueue />);
    expect(await screen.findByText("You don't have access")).toBeInTheDocument();
  });
});
