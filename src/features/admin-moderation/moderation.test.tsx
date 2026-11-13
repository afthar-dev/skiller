import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
let permissions: string[] = [];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions } }) }));
// The reels barrel pulls in the whole reels feature; only its report reasons matter here.
vi.mock("@/features/reels", async () => ({ REPORT_REASONS: (await vi.importActual<typeof import("@/features/reels/report-dialog")>("@/features/reels/report-dialog")).REPORT_REASONS }));
let url = "/admin/moderation";
const push = vi.fn((next: string) => {
  url = next;
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => url.split("?")[0],
  useSearchParams: () => new URLSearchParams(url.split("?")[1] ?? ""),
}));

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { ContentHides } from "./content-hides";
import { ModerationQueue } from "./moderation-queue";

const item = (over: Record<string, unknown> = {}) => ({
  targetType: "REEL_COMMENT",
  targetId: "c1",
  ownerId: "u9",
  reportCount: 3,
  reasons: { SPAM: 2, HARASSMENT: 1 },
  firstReportedAt: "2026-11-01T10:00:00.000Z",
  lastReportedAt: "2026-11-02T10:00:00.000Z",
  autoHidden: true,
  targetKind: null,
  preview: { text: "buy now <script>alert(1)</script> **bold**", status: "HIDDEN" },
  ...over,
});

let queue: ReturnType<typeof item>[] = [];
function routes(extra: Record<string, Handler> = {}) {
  wire(api, { "GET /v1/admin/moderation/reports": () => ok({ items: queue, nextCursor: null }), ...extra });
}

beforeEach(() => {
  url = "/admin/moderation";
  push.mockClear();
  permissions = ["moderation.review", "course.review"];
  queue = [item(), item({ targetType: "REEL", targetId: "r1", reportCount: 1, reasons: { COPYRIGHT: 1 }, autoHidden: false, preview: { text: "My reel", status: "PUBLISHED" } })];
  routes();
});

const rowOf = (text: string) => screen.getByText(text, { exact: false }).closest("tr") as HTMLElement;

describe("moderation queue", () => {
  it("shows the target preview as plain text, with the reasons by their Phase 4 names", async () => {
    renderWithClient(<ModerationQueue />);
    const text = await screen.findByText("buy now <script>alert(1)</script> **bold**");
    expect(text.tagName).toBe("P");
    expect(text.querySelector("script")).toBeNull();
    expect(text.innerHTML).not.toContain("<script");
    const row = rowOf("buy now");
    expect(within(row).getByText("Reel comment")).toBeInTheDocument();
    expect(within(row).getByText("Held back automatically")).toBeInTheDocument();
    expect(within(row).getByText("Spam or misleading: 2")).toBeInTheDocument();
    expect(within(row).getByText("Harassment or bullying: 1")).toBeInTheDocument();
    expect(within(rowOf("My reel")).getByRole("link", { name: "Open reel" })).toHaveAttribute("href", "/reels/r1");
  });

  it("says the content is gone when there is no preview", async () => {
    queue = [item({ preview: null })];
    routes();
    renderWithClient(<ModerationQueue />);
    expect(await screen.findByText("The content is gone.")).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    queue = [];
    routes();
    renderWithClient(<ModerationQueue />);
    expect(await screen.findByText("The queue is empty")).toBeInTheDocument();
  });

  it("needs a note, then removes the item from the queue after the API succeeds", async () => {
    routes({ "POST /v1/admin/moderation/targets/{type}/{id}/uphold": () => ok({ targetType: "REEL_COMMENT", targetId: "c1", decision: "UPHELD", reports: 3, strike: null, restrictedUntil: null, restored: false }) });
    renderWithClient(<ModerationQueue />);
    await userEvent.click(await screen.findByRole("button", { name: "Uphold reports on Reel comment c1" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Uphold" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Note"), "clear spam");
    queue = [queue[1]]; // what the API will answer after the decision
    await userEvent.click(dialog.getByRole("button", { name: "Uphold" }));
    await waitFor(() => expect(screen.queryByText(/buy now/)).not.toBeInTheDocument());
    expect(api.POST).toHaveBeenCalledTimes(1);
    expect(api.POST).toHaveBeenCalledWith("/v1/admin/moderation/targets/{type}/{id}/uphold", { params: { path: { type: "REEL_COMMENT", id: "c1" } }, body: { note: "clear spam" } });
    expect(screen.getByText("My reel")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Reports upheld.");
  });

  it("keeps the item and shows the error when the API refuses", async () => {
    routes({ "POST /v1/admin/moderation/targets/{type}/{id}/dismiss": () => fail(409, "MODERATION_OWN_CONTENT", null, "You cannot decide on your own content") });
    renderWithClient(<ModerationQueue />);
    await userEvent.click(await screen.findByRole("button", { name: "Dismiss reports on Reel comment c1" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Note"), "fine");
    await userEvent.click(dialog.getByRole("button", { name: "Dismiss" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("You cannot decide on your own content");
    expect(screen.getAllByText(/buy now/).length).toBeGreaterThan(0);
    expect(api.POST).toHaveBeenCalledWith("/v1/admin/moderation/targets/{type}/{id}/dismiss", expect.objectContaining({ body: { note: "fine" } }));
  });

  it("offers Hide on a course review only to a member who may review courses", async () => {
    queue = [item({ targetType: "COURSE_REVIEW", targetId: "rv1", preview: { text: "meh", status: "PUBLISHED" }, autoHidden: false })];
    routes({ "POST /v1/admin/reviews/{id}/hide": () => ok({ id: "rv1", hidden: true }) });
    renderWithClient(<ModerationQueue />);
    await userEvent.click(await screen.findByRole("button", { name: "Hide Course review rv1" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Hide review" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Reason"), "abusive");
    await userEvent.click(dialog.getByRole("button", { name: "Hide review" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/reviews/{id}/hide", { params: { path: { id: "rv1" } }, body: { reason: "abusive" } }));
  });

  it("offers no Hide for a review whose content is gone", async () => {
    queue = [item({ targetType: "COURSE_REVIEW", targetId: "rv2", preview: null, autoHidden: false })];
    renderWithClient(<ModerationQueue />);
    expect(await screen.findByText("The content is gone.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Hide / })).not.toBeInTheDocument();
  });

  it("hides a question or an answer straight from its queue row, by the kind the API gives", async () => {
    queue = [
      item({ targetType: "COURSE_QA", targetKind: "QUESTION", targetId: "q1", preview: { text: "How?", status: "VISIBLE" }, autoHidden: false }),
      item({ targetType: "COURSE_QA", targetKind: "ANSWER", targetId: "a1", preview: { text: "Like this", status: "VISIBLE" }, autoHidden: false }),
    ];
    routes({
      "POST /v1/admin/questions/{id}/hide": () => ok({ id: "q1", hidden: true }),
      "POST /v1/admin/answers/{id}/hide": () => ok({ id: "a1", hidden: true }),
    });
    renderWithClient(<ModerationQueue />);
    await userEvent.click(await screen.findByRole("button", { name: "Hide Course Q&A q1" }));
    let dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("heading", { name: "Hide this question?" })).toBeInTheDocument();
    await userEvent.type(dialog.getByLabelText("Reason"), "off topic");
    await userEvent.click(dialog.getByRole("button", { name: "Hide question" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/questions/{id}/hide", { params: { path: { id: "q1" } }, body: { reason: "off topic" } }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await userEvent.click(screen.getByRole("button", { name: "Hide Course Q&A a1" }));
    dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Reason"), "rude");
    await userEvent.click(dialog.getByRole("button", { name: "Hide answer" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/answers/{id}/hide", { params: { path: { id: "a1" } }, body: { reason: "rude" } }));
  });

  it("offers Show again for a hidden item and unhides it with the same kind", async () => {
    queue = [item({ targetType: "COURSE_QA", targetKind: "ANSWER", targetId: "a1", preview: { text: "Like this", status: "HIDDEN" } })];
    routes({ "POST /v1/admin/answers/{id}/unhide": () => ok({ id: "a1", hidden: false }) });
    renderWithClient(<ModerationQueue />);
    await userEvent.click(await screen.findByRole("button", { name: "Show again Course Q&A a1" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Reason"), "wrongly reported");
    await userEvent.click(dialog.getByRole("button", { name: "Show answer" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/answers/{id}/unhide", { params: { path: { id: "a1" } }, body: { reason: "wrongly reported" } }));
  });

  it("falls back to the content page when the API does not say which kind a Q&A item is", async () => {
    queue = [item({ targetType: "COURSE_QA", targetKind: null, targetId: "q9", preview: { text: "?", status: "VISIBLE" } })];
    routes();
    renderWithClient(<ModerationQueue />);
    expect(await screen.findByRole("link", { name: "Hide or show…" })).toHaveAttribute("href", "/admin/content?id=q9");
    expect(screen.queryByRole("button", { name: /^Hide Course/ })).not.toBeInTheDocument();
  });

  it("hides the Hide button without course.review", async () => {
    permissions = ["moderation.review"];
    queue = [item({ targetType: "COURSE_REVIEW", targetId: "rv1" })];
    routes();
    renderWithClient(<ModerationQueue />);
    await screen.findByRole("button", { name: "Uphold reports on Course review rv1" });
    expect(screen.queryByRole("button", { name: /^Hide/ })).not.toBeInTheDocument();
  });

  it("shows no access when the queue answers 403", async () => {
    routes({ "GET /v1/admin/moderation/reports": () => fail(403, "FORBIDDEN") });
    renderWithClient(<ModerationQueue />);
    expect(await screen.findByText("You don't have access")).toBeInTheDocument();
  });
});

describe("content hides", () => {
  it("hides and shows again by kind and id, with a required reason", async () => {
    url = "/admin/content?id=q7";
    routes({
      "POST /v1/admin/questions/{id}/hide": () => ok({ id: "q7", hidden: true }),
      "POST /v1/admin/questions/{id}/unhide": () => ok({ id: "q7", hidden: false }),
    });
    renderWithClient(<ContentHides />);
    expect(screen.getByLabelText("ID")).toHaveValue("q7");
    await userEvent.selectOptions(screen.getByLabelText("What is it?"), "question");
    const hide = screen.getByRole("button", { name: "Hide" });
    expect(hide).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Reason"), "off topic");
    await userEvent.click(hide);
    expect(await screen.findByText("Question q7 is now hidden.")).toBeInTheDocument();
    expect(api.POST).toHaveBeenCalledWith("/v1/admin/questions/{id}/hide", { params: { path: { id: "q7" } }, body: { reason: "off topic" } });
    await userEvent.type(screen.getByLabelText("Reason"), "it was fine");
    await userEvent.click(screen.getByRole("button", { name: "Show again" }));
    expect(await screen.findByText("Question q7 is now shown.")).toBeInTheDocument();
  });

  it("shows the API's refusal", async () => {
    routes({ "POST /v1/admin/answers/{id}/hide": () => fail(404, "ANSWER_NOT_FOUND", null, "No such answer") });
    renderWithClient(<ContentHides />);
    await userEvent.selectOptions(screen.getByLabelText("What is it?"), "answer");
    await userEvent.type(screen.getByLabelText("ID"), "zzz");
    await userEvent.type(screen.getByLabelText("Reason"), "spam");
    await userEvent.click(screen.getByRole("button", { name: "Hide" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No such answer");
  });
});
