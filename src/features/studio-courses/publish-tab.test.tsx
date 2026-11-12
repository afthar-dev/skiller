import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));

import { PublishTab } from "./publish-tab";
import { course, fail, ok, plan, renderWithClient, wire, type Handler } from "@/test/studio-support";

let data = course();
let subscription = plan(1, 3);

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/studio/courses/{id}": () => ok(data),
    "GET /v1/subscriptions/me": () => ok(subscription),
    ...extra,
  });
}

beforeEach(() => {
  data = course();
  subscription = plan(1, 3);
  routes();
});

describe("publish tab", () => {
  it("shows what is missing as a checklist when the course is not publishable", async () => {
    routes({
      "POST /v1/studio/courses/{id}/submit": () =>
        fail(422, "COURSE_NOT_PUBLISHABLE", {
          reasons: [
            { code: "NO_THUMBNAIL", message: "Add a thumbnail" },
            { code: "VIDEO_NOT_READY", message: "2 video lessons have no video that is ready to play" },
          ],
        }),
    });
    renderWithClient(<PublishTab courseId="c1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Submit for review" }));
    const list = await screen.findByRole("alert");
    const items = within(list).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual(["[ ]Add a thumbnail", "[ ]2 video lessons have no video that is ready to play"]);
    expect(api.POST).toHaveBeenCalledWith("/v1/studio/courses/{id}/submit", { params: { path: { id: "c1" } } });
  });

  it("submits a complete draft", async () => {
    routes({ "POST /v1/studio/courses/{id}/submit": () => ok({ ...data, status: "IN_REVIEW" }) });
    renderWithClient(<PublishTab courseId="c1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Submit for review" }));
    expect(await screen.findByText(/A moderator is reviewing this course/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Withdraw to draft" })).toBeInTheDocument();
  });

  it("shows the plan limit before submitting and blocks the button when the plan is full", async () => {
    subscription = plan(3, 3);
    renderWithClient(<PublishTab courseId="c1" />);
    expect(await screen.findByText(/no free slot/i)).toBeInTheDocument();
    expect(screen.getByText(/of/, { selector: "p" })).toHaveTextContent("3 of 3");
    expect(screen.getByRole("button", { name: "Submit for review" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/settings/plan");
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("shows usage under the limit and allows submitting", async () => {
    renderWithClient(<PublishTab courseId="c1" />);
    expect(await screen.findByText(/Published courses on your plan/)).toHaveTextContent("1 of 3");
    expect(screen.getByRole("button", { name: "Submit for review" })).toBeEnabled();
  });

  it("does not block when the plan has no cap", async () => {
    subscription = plan(9, null);
    renderWithClient(<PublishTab courseId="c1" />);
    expect(await screen.findByRole("button", { name: "Submit for review" })).toBeEnabled();
    expect(screen.queryByText(/Published courses on your plan/)).not.toBeInTheDocument();
  });

  it("explains a refusal from the plan limit with a link to the plans", async () => {
    routes({ "POST /v1/studio/courses/{id}/submit": () => fail(403, "ENTITLEMENT_LIMIT_REACHED", { key: "max_published_courses", limit: 1 }) });
    renderWithClient(<PublishTab courseId="c1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Submit for review" }));
    expect(await screen.findByText(/plan's limit has been reached/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See plans" })).toBeInTheDocument();
  });

  it("shows the reason a moderator gave when the course was rejected", async () => {
    data = course({ rejectionReason: "The audio is too quiet." });
    renderWithClient(<PublishTab courseId="c1" />);
    expect(await screen.findByText("Rejected")).toBeInTheDocument();
    expect(screen.getByText("The audio is too quiet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit for review" })).toBeEnabled();
  });

  it("withdraws a course that is in review", async () => {
    data = course({ status: "IN_REVIEW" });
    routes({ "POST /v1/studio/courses/{id}/withdraw": () => ok({ ...data, status: "DRAFT" }) });
    renderWithClient(<PublishTab courseId="c1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Withdraw to draft" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/studio/courses/{id}/withdraw", { params: { path: { id: "c1" } } }));
    expect(await screen.findByRole("button", { name: "Submit for review" })).toBeInTheDocument();
  });

  it("archives a published course only after confirming", async () => {
    data = course({ status: "PUBLISHED" });
    routes({ "POST /v1/studio/courses/{id}/archive": () => ok({ ...data, status: "ARCHIVED" }) });
    renderWithClient(<PublishTab courseId="c1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Archive course" }));
    expect(api.POST).not.toHaveBeenCalled();
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/keep their access/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(api.POST).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Archive course" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Archive" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/studio/courses/{id}/archive", { params: { path: { id: "c1" } } }));
    expect(await screen.findByText(/This course is archived/)).toBeInTheDocument();
  });
});
