import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));
const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/studio" }));

import { CourseList } from "./course-list";
import { categories, course, fail, ok, plan, renderWithClient, wire, type Handler } from "@/test/studio-support";

let items = [course()];

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/studio/courses": () => ok({ items, nextCursor: null }),
    "GET /v1/subscriptions/me": () => ok(plan(1, 3)),
    "GET /v1/categories": () => ok(categories()),
    ...extra,
  });
}

beforeEach(() => {
  push.mockReset();
  items = [course()];
  routes();
});

describe("studio home", () => {
  it("lists courses with a status chip for each state and the reason for a rejection", async () => {
    items = [
      course({ id: "a", title: "Draft one" }),
      course({ id: "b", title: "Sent back", rejectionReason: "Needs a clearer intro." }),
      course({ id: "c", title: "Being read", status: "IN_REVIEW" }),
      course({ id: "d", title: "Live one", status: "PUBLISHED", enrolmentCount: 12 }),
      course({ id: "e", title: "Old one", status: "ARCHIVED", pricePaise: "0" }),
    ];
    renderWithClient(<CourseList />);
    const rows = await screen.findAllByRole("listitem");
    const chip = (title: string) => {
      const row = rows.find((r) => within(r).queryByRole("link", { name: title }));
      return row?.querySelector("span.rounded-full")?.textContent;
    };
    expect(chip("Draft one")).toBe("Draft");
    expect(chip("Sent back")).toBe("Rejected");
    expect(chip("Being read")).toBe("In review");
    expect(chip("Live one")).toBe("Published");
    expect(chip("Old one")).toBe("Archived");
    expect(screen.getByText("Needs a clearer intro.")).toBeInTheDocument();
    expect(screen.getByText(/12 learners/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sent back" })).toHaveAttribute("href", "/studio/courses/b/details");
    expect(screen.getByText("1 of 3 published courses on your plan")).toBeInTheDocument();
  });

  it("shows an empty state that starts a course", async () => {
    items = [];
    renderWithClient(<CourseList />);
    expect(await screen.findByText("No courses yet")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create your first course" })).toBeInTheDocument();
  });

  it("creates a draft and opens its builder", async () => {
    routes({ "POST /v1/studio/courses": () => ok(course({ id: "new1", title: "My course" }), 201) });
    renderWithClient(<CourseList />);
    await userEvent.click(await screen.findByRole("button", { name: "Create course" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Title"), "My course");
    await waitFor(() => expect(within(dialog).getByLabelText("Category")).toHaveValue("cat1"));
    await userEvent.selectOptions(within(dialog).getByLabelText("Category"), "cat2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/studio/courses", { body: { title: "My course", categoryId: "cat2", language: "en" } }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/courses/new1/details"));
  });

  it("does not create a course without a proper title", async () => {
    renderWithClient(<CourseList />);
    await userEvent.click(await screen.findByRole("button", { name: "Create course" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Title"), "ab");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/at least 3 characters/);
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("shows the reason when creating fails", async () => {
    routes({ "POST /v1/studio/courses": () => fail(403, "ENTITLEMENT_LIMIT_REACHED") });
    renderWithClient(<CourseList />);
    await userEvent.click(await screen.findByRole("button", { name: "Create course" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Title"), "A fine title");
    await waitFor(() => expect(within(dialog).getByLabelText("Category")).toHaveValue("cat1"));
    await userEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/limit has been reached/i);
    expect(push).not.toHaveBeenCalled();
  });

  it("shows an error with a retry when the list cannot load", async () => {
    routes({ "GET /v1/studio/courses": () => fail(500, "INTERNAL") });
    renderWithClient(<CourseList />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
