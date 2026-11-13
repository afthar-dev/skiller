import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
let permissions = ["course.categories.manage"];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions } }) }));

import { fail, gone, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { CategoryManager } from "./category-manager";

let list = [
  { id: "c1", slug: "design", name: "Design", position: 0, isActive: true },
  { id: "c2", slug: "music", name: "Music", position: 1, isActive: false },
];
function routes(extra: Record<string, Handler> = {}) {
  wire(api, { "GET /v1/admin/course-categories": () => ok({ items: list }), ...extra });
}

beforeEach(() => {
  permissions = ["course.categories.manage"];
  list = [
    { id: "c1", slug: "design", name: "Design", position: 0, isActive: true },
    { id: "c2", slug: "music", name: "Music", position: 1, isActive: false },
  ];
  routes();
});

describe("categories", () => {
  it("lists every category, inactive ones included", async () => {
    renderWithClient(<CategoryManager />);
    const row = (await screen.findByText("Music")).closest("tr") as HTMLElement;
    expect(within(row).getByText("Hidden")).toBeInTheDocument();
    expect(within(screen.getByText("Design").closest("tr") as HTMLElement).getByText("Shown")).toBeInTheDocument();
  });

  it("creates a category", async () => {
    routes({ "POST /v1/admin/course-categories": () => ok({ id: "c3", slug: "art", name: "Art", position: 4, isActive: true }, 201) });
    renderWithClient(<CategoryManager />);
    await userEvent.click(await screen.findByRole("button", { name: "New category" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Name"), "A");
    expect(dialog.getByRole("button", { name: "Save" })).toBeDisabled(); // too short
    await userEvent.type(dialog.getByLabelText("Name"), "rts");
    await userEvent.type(dialog.getByLabelText(/Position/), "4");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/course-categories", { body: { name: "Arts", position: 4, isActive: true } }));
  });

  it("an edit sends only what changed", async () => {
    routes({ "PATCH /v1/admin/course-categories/{id}": () => ok({ ...list[1], isActive: true }) });
    renderWithClient(<CategoryManager />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit Music" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByLabelText(/Show it in the catalog/));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/admin/course-categories/{id}", { params: { path: { id: "c2" } }, body: { isActive: true } }));
  });

  it("deletes after confirming", async () => {
    routes({ "DELETE /v1/admin/course-categories/{id}": () => gone() });
    renderWithClient(<CategoryManager />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete Music" }));
    expect(api.DELETE).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete category" }));
    await waitFor(() => expect(api.DELETE).toHaveBeenCalledWith("/v1/admin/course-categories/{id}", { params: { path: { id: "c2" } } }));
  });

  it("shows the API's error when the category is in use, and keeps it", async () => {
    routes({ "DELETE /v1/admin/course-categories/{id}": () => fail(409, "CATEGORY_IN_USE", null, "Courses use this category; deactivate it instead of deleting it") });
    renderWithClient(<CategoryManager />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete Design" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete category" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Courses use this category; deactivate it instead of deleting it");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("hides New category without the permission", async () => {
    permissions = [];
    renderWithClient(<CategoryManager />);
    await screen.findByText("Design");
    expect(screen.queryByRole("button", { name: "New category" })).not.toBeInTheDocument();
  });

  it("shows no access for a 403", async () => {
    routes({ "GET /v1/admin/course-categories": () => fail(403, "FORBIDDEN") });
    renderWithClient(<CategoryManager />);
    expect(await screen.findByText("You don't have access")).toBeInTheDocument();
  });
});
