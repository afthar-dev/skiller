import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));

import { course, fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { AnalyticsView } from "./analytics-view";

const analytics = (over: Record<string, unknown> = {}) => ({
  courseId: "c1",
  range: { from: "2026-10-14", to: "2026-11-12" },
  enrolments: {
    total: 42,
    byDay: [
      { date: "2026-11-10", FREE: 1, PURCHASE: 3, ORG_SEAT: 0, total: 4 },
      { date: "2026-11-11", FREE: 0, PURCHASE: 6, ORG_SEAT: 0, total: 6 },
    ],
  },
  activeEnrolments: 40,
  completedEnrolments: 10,
  completionRate: 0.25,
  rating: { avg: 4.6, count: 12 },
  revenue: { currency: "INR", soldPaise: "2495000", refundedPaise: "49900", netPaise: "2445100" },
  upgradeRequired: false,
  lessons: [
    { lessonId: "l1", title: "Intro", type: "VIDEO", completedCount: 30, completionShare: 0.75, watchSeconds: 5400 },
    { lessonId: "l2", title: "Read me", type: "ARTICLE", completedCount: 10, completionShare: 0.25, watchSeconds: 0 },
  ],
  ...over,
});

const review = (over: Record<string, unknown> = {}) => ({
  id: "r1",
  rating: 4,
  body: "Clear and practical",
  createdAt: "2026-11-01T00:00:00.000Z",
  updatedAt: "2026-11-01T00:00:00.000Z",
  reply: null,
  repliedAt: null,
  author: { handle: "bo", displayName: "Bo", avatarAssetId: null },
  ...over,
});

let data = analytics();
let reviews: unknown[] = [review()];

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/studio/courses/{id}": () => ok(course({ status: "PUBLISHED" })),
    "GET /v1/studio/courses/{id}/analytics": () => ok(data),
    "GET /v1/courses/{slug}/reviews": () => ok({ items: reviews, nextCursor: null, summary: { ratingAvg: 4.6, ratingCount: 12 } }),
    ...extra,
  });
}

const analyticsCalls = () => api.GET.mock.calls.filter((c) => c[0] === "/v1/studio/courses/{id}/analytics");

beforeEach(() => {
  data = analytics();
  reviews = [review()];
  routes();
});

describe("course analytics", () => {
  it("shows enrolments, revenue as the API's paise strings, completion and rating", async () => {
    renderWithClient(<AnalyticsView courseId="c1" />);
    const enrolments = await screen.findByRole("group", { name: "Enrolments" });
    expect(within(enrolments).getByText("42")).toBeInTheDocument();
    const revenue = screen.getByRole("group", { name: "Revenue" });
    expect(within(revenue).getByText("₹24,950")).toBeInTheDocument();
    expect(within(revenue).getByText("₹499")).toBeInTheDocument();
    expect(within(revenue).getByText("₹24,451")).toBeInTheDocument();
    const completion = screen.getByRole("group", { name: "Completion" });
    expect(within(completion).getByText("25%")).toBeInTheDocument();
    expect(within(completion).getByText(/10 of 40/)).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Rating" })).getByText("4.6")).toBeInTheDocument();
  });

  it("shows drop-off and watch time per lesson when the API returns them", async () => {
    renderWithClient(<AnalyticsView courseId="c1" />);
    const table = await screen.findByRole("table", { name: "Lessons" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows[0]).toHaveTextContent("Intro");
    expect(rows[0]).toHaveTextContent("75%");
    expect(rows[0]).toHaveTextContent("1 h 30 min");
    expect(rows[1]).toHaveTextContent("Read me");
    expect(screen.queryByText(/upgrade/i)).not.toBeInTheDocument();
  });

  it("shows an upgrade prompt instead of lesson numbers when the plan has no per-lesson analytics", async () => {
    data = analytics({ upgradeRequired: true, lessons: undefined });
    renderWithClient(<AnalyticsView courseId="c1" />);
    expect(await screen.findByText(/drop-off and watch time/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/settings/plan");
    expect(screen.queryByRole("table", { name: "Lessons" })).not.toBeInTheDocument();
    // The numbers that every plan has are still there.
    expect(screen.getByRole("group", { name: "Enrolments" })).toBeInTheDocument();
  });

  it("asks again with the range chosen from the picker", async () => {
    renderWithClient(<AnalyticsView courseId="c1" />);
    await screen.findByRole("group", { name: "Enrolments" });
    await userEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
    await waitFor(() => expect(analyticsCalls().length).toBe(2));
    const query = (analyticsCalls()[1][1] as { params: { query: { from: string; to: string } } }).params.query;
    expect(query.from).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(query.to).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(query.from < query.to).toBe(true);
  });

  it("does not ask for a custom range that is backwards", async () => {
    renderWithClient(<AnalyticsView courseId="c1" />);
    await screen.findByRole("group", { name: "Enrolments" });
    await userEvent.type(screen.getByLabelText("From"), "2026-11-10");
    await userEvent.type(screen.getByLabelText("To"), "2026-11-01");
    await userEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/on or before/);
    expect(analyticsCalls()).toHaveLength(1);
  });

  it("shows the error with a retry when the numbers cannot load", async () => {
    routes({ "GET /v1/studio/courses/{id}/analytics": () => fail(500, "INTERNAL") });
    renderWithClient(<AnalyticsView courseId="c1" />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("review replies", () => {
  it("sends a reply and shows it under the review", async () => {
    routes({ "PUT /v1/studio/reviews/{id}/reply": ({ body }) => ok(review({ reply: (body as { body: string }).body, repliedAt: "2026-11-12T00:00:00.000Z" })) });
    renderWithClient(<AnalyticsView courseId="c1" />);
    const item = (await screen.findByText("Clear and practical")).closest("li") as HTMLElement;
    await userEvent.click(within(item).getByRole("button", { name: "Reply" }));
    await userEvent.type(within(item).getByLabelText("Your reply"), "Thank you!");
    await userEvent.click(within(item).getByRole("button", { name: "Save reply" }));
    expect(api.PUT).toHaveBeenCalledWith("/v1/studio/reviews/{id}/reply", { params: { path: { id: "r1" } }, body: { body: "Thank you!" } });
    expect(await within(item).findByText("Thank you!")).toBeInTheDocument();
    expect(within(item).getByRole("button", { name: "Edit reply" })).toBeInTheDocument();
  });

  it("starts an edit from the reply already there", async () => {
    reviews = [review({ reply: "Welcome", repliedAt: "2026-11-02T00:00:00.000Z" })];
    renderWithClient(<AnalyticsView courseId="c1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit reply" }));
    expect(screen.getByLabelText("Your reply")).toHaveValue("Welcome");
  });

  it("keeps the text and shows the API's reason when the reply is refused", async () => {
    routes({ "PUT /v1/studio/reviews/{id}/reply": () => fail(429, "RATE_LIMITED", { retryAfterSec: 120 }) });
    renderWithClient(<AnalyticsView courseId="c1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Reply" }));
    await userEvent.type(screen.getByLabelText("Your reply"), "Hi");
    await userEvent.click(screen.getByRole("button", { name: "Save reply" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/2 minutes/);
    expect(screen.getByLabelText("Your reply")).toHaveValue("Hi");
  });

  it("says reviews come with publishing when the course is not public yet", async () => {
    routes({
      "GET /v1/studio/courses/{id}": () => ok(course({ status: "DRAFT" })),
      "GET /v1/courses/{slug}/reviews": () => fail(404, "COURSE_NOT_FOUND"),
    });
    renderWithClient(<AnalyticsView courseId="c1" />);
    expect(await screen.findByText(/reviews appear once the course is published/i)).toBeInTheDocument();
  });
});
