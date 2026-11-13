import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

let permissions: string[] = [];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions } }) }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));

import { fail, gone, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { RoleList } from "./role-list";
import { EditRolePage, NewRolePage } from "./role-editor";

const role = (over: Record<string, unknown> = {}) => ({ id: "r1", key: "support", name: "Support", scope: "PLATFORM", isSystem: false, permissionKeys: ["user.view", "audit.view"], createdAt: "x", ...over });
const catalog = {
  items: [
    { key: "user.view", description: "See users", module: "admin", orphan: false },
    { key: "user.suspend", description: "Suspend users", module: "admin", orphan: false },
    { key: "audit.view", description: "Read the audit log", module: "audit", orphan: false },
    { key: "old.thing", description: "Gone", module: "audit", orphan: true },
  ],
};
let roles = [role(), role({ id: "r2", key: "super_admin", name: "Super admin", isSystem: true, permissionKeys: ["user.view"] })];

function routes(extra: Record<string, Handler> = {}) {
  wire(api, { "GET /v1/admin/roles": () => ok({ items: roles }), "GET /v1/admin/permissions": () => ok(catalog), ...extra });
}

beforeEach(() => {
  push.mockClear();
  permissions = ["rbac.view", "rbac.manage"];
  roles = [role(), role({ id: "r2", key: "super_admin", name: "Super admin", isSystem: true, permissionKeys: ["user.view"] })];
  routes();
});

describe("role list", () => {
  it("lists roles; system roles have no Delete", async () => {
    renderWithClient(<RoleList />);
    expect(await screen.findByText("Support")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Delete Support" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete Super admin" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New role" })).toHaveAttribute("href", "/admin/roles/new");
  });

  it("shows view-only for a member who cannot manage roles", async () => {
    permissions = ["rbac.view"];
    renderWithClient(<RoleList />);
    await screen.findByText("Support");
    expect(screen.getByRole("link", { name: "View Support" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New role" })).not.toBeInTheDocument();
  });

  it("deletes after confirming, and shows the API's reason when it refuses", async () => {
    routes({ "DELETE /v1/admin/roles/{id}": () => fail(409, "ROLE_IN_USE", null, "Role is still held by 2 people") });
    renderWithClient(<RoleList />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete Support" }));
    expect(api.DELETE).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete role" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Role is still held by 2 people");
    routes({ "DELETE /v1/admin/roles/{id}": () => gone() });
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete role" }));
    await waitFor(() => expect(api.DELETE).toHaveBeenCalledWith("/v1/admin/roles/{id}", { params: { path: { id: "r1" } } }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("role editor", () => {
  it("groups the API's permissions and ticks what the role holds", async () => {
    renderWithClient(<EditRolePage roleId="r1" />);
    expect(await screen.findByRole("checkbox", { name: /user\.view/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /user\.suspend/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: /audit\.view/ })).toBeChecked();
    expect(screen.getByText(/no longer declared/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("sends only the name when only the name changed", async () => {
    routes({ "PATCH /v1/admin/roles/{id}": () => ok(role({ name: "Helpers" })) });
    renderWithClient(<EditRolePage roleId="r1" />);
    const name = await screen.findByLabelText("Name");
    await userEvent.clear(name);
    await userEvent.type(name, "Helpers");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledTimes(1));
    expect(api.PATCH).toHaveBeenCalledWith("/v1/admin/roles/{id}", { params: { path: { id: "r1" } }, body: { name: "Helpers" } });
  });

  it("sends the permission set, and no name, when only the permissions changed", async () => {
    routes({ "PATCH /v1/admin/roles/{id}": () => ok(role()) });
    renderWithClient(<EditRolePage roleId="r1" />);
    await userEvent.click(await screen.findByRole("checkbox", { name: /user\.suspend/ }));
    await userEvent.click(screen.getByRole("checkbox", { name: /audit\.view/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledTimes(1));
    const body = (api.PATCH.mock.calls[0][1] as { body: { permissionKeys: string[] } }).body;
    expect(Object.keys(body)).toEqual(["permissionKeys"]);
    expect([...body.permissionKeys].sort()).toEqual(["user.suspend", "user.view"]);
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
  });

  it("treats ticking and unticking as no change", async () => {
    renderWithClient(<EditRolePage roleId="r1" />);
    const box = await screen.findByRole("checkbox", { name: /user\.suspend/ });
    await userEvent.click(box);
    await userEvent.click(box);
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("keeps super_admin permissions fixed", async () => {
    renderWithClient(<EditRolePage roleId="r2" />);
    expect(await screen.findByRole("checkbox", { name: /user\.view/ })).toBeDisabled();
    expect(screen.getByText(/always holds every permission/)).toBeInTheDocument();
  });

  it("is read-only without rbac.manage", async () => {
    permissions = ["rbac.view"];
    renderWithClient(<EditRolePage roleId="r1" />);
    expect(await screen.findByRole("checkbox", { name: /user\.view/ })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
  });

  it("creates a role with the full chosen set and returns to the list", async () => {
    routes({ "POST /v1/admin/roles": () => ok(role({ id: "r9", key: "helper" }), 201) });
    renderWithClient(<NewRolePage />);
    const create = await screen.findByRole("button", { name: "Create role" });
    expect(create).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Key"), "Bad Key");
    expect(create).toBeDisabled();
    await userEvent.clear(screen.getByLabelText("Key"));
    await userEvent.type(screen.getByLabelText("Key"), "helper");
    await userEvent.type(screen.getByLabelText("Name"), "Helper");
    await userEvent.click(screen.getByRole("checkbox", { name: /user\.view/ }));
    await userEvent.click(create);
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/roles", { body: { key: "helper", name: "Helper", scope: "PLATFORM", permissionKeys: ["user.view"] } }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/roles"));
  });
});
