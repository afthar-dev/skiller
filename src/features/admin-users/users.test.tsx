import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

let permissions: string[] = [];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions } }) }));

let url = "/admin/users";
const push = vi.fn((next: string) => {
  url = next;
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => url.split("?")[0],
  useSearchParams: () => new URLSearchParams(url.split("?")[1] ?? ""),
}));

import { fail, gone, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { UserDetail } from "./user-detail";
import { UsersList } from "./users-list";

const row = (over: Record<string, unknown> = {}) => ({ id: "u1", email: "ada@example.com", status: "ACTIVE", handle: "ada", displayName: "Ada Lovelace", roles: ["learner"], createdAt: "2026-01-01T00:00:00.000Z", ...over });
const detail = (over: Record<string, unknown> = {}) => ({
  user: { id: "u1", email: "ada@example.com", status: "ACTIVE", emailVerifiedAt: "2026-01-01T00:00:00.000Z", createdAt: "2026-01-01T00:00:00.000Z" },
  profile: { id: "p1", handle: "ada", displayName: "Ada Lovelace", headline: "<b>Engineer</b>", avatarAssetId: null, avatarUrl: null },
  roles: [{ id: "g1", userId: "u1", roleKey: "support", orgId: null, expiresAt: null, createdAt: "2026-01-01T00:00:00.000Z" }],
  activeSessions: 2,
  recentAudit: [{ id: "a1", actorId: "x", action: "user.suspend", targetType: "user", targetId: "u1", before: null, after: null, ip: null, requestId: null, createdAt: "2026-01-02T00:00:00.000Z" }],
  ...over,
});
const roleList = { items: [{ id: "r1", key: "support", name: "Support", scope: "PLATFORM", isSystem: false, permissionKeys: [], createdAt: "x" }, { id: "r2", key: "org_owner", name: "Owner", scope: "ORG", isSystem: true, permissionKeys: [], createdAt: "x" }] };

const roleSelect = () =>
  waitFor(() => {
    const el = screen.getByLabelText("Add role");
    expect(el.tagName).toBe("SELECT");
    return el;
  });

let users = [row()];
function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/admin/users": () => ok({ items: users, nextCursor: null }),
    "GET /v1/admin/users/{id}": () => ok(detail()),
    "GET /v1/admin/roles": () => ok(roleList),
    ...extra,
  });
}

beforeEach(() => {
  url = "/admin/users";
  push.mockClear();
  permissions = ["user.view", "user.suspend", "user.revoke_sessions", "role.grant", "rbac.view"];
  users = [row()];
  routes();
});

describe("users list", () => {
  it("lists users with status, roles and a link to the detail", async () => {
    renderWithClient(<UsersList />);
    const link = await screen.findByRole("link", { name: "Ada Lovelace" });
    expect(link).toHaveAttribute("href", "/admin/users/u1");
    expect(within(screen.getByRole("table")).getByText("Active")).toBeInTheDocument();
    expect(screen.getByText("learner")).toBeInTheDocument();
  });

  it("reads filters from the url and sends them with the cursor", async () => {
    url = "/admin/users?q=ada&status=SUSPENDED&role=support&cursor=c9";
    renderWithClient(<UsersList />);
    await screen.findByRole("link", { name: "Ada Lovelace" });
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/users", { params: { query: { cursor: "c9", q: "ada", status: "SUSPENDED", role: "support" } } });
    expect(screen.getByLabelText("Search")).toHaveValue("ada");
    expect(screen.getByLabelText("Status")).toHaveValue("SUSPENDED");
  });

  it("puts a search in the url without a cursor, and ignores a hand-edited status", async () => {
    url = "/admin/users?status=BOGUS&cursor=c1";
    renderWithClient(<UsersList />);
    await screen.findByRole("link", { name: "Ada Lovelace" });
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/users", { params: { query: { cursor: "c1" } } });
    await userEvent.type(screen.getByLabelText("Search"), "grace");
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(push).toHaveBeenCalledWith("/admin/users?status=BOGUS&q=grace");
  });

  it("does not send a one-letter search", async () => {
    url = "/admin/users?q=a";
    renderWithClient(<UsersList />);
    await screen.findByRole("link", { name: "Ada Lovelace" });
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/users", { params: { query: {} } });
    expect(screen.getByText(/at least 2 characters/)).toBeInTheDocument();
  });

  it("shows the no-access state when the API says 403", async () => {
    routes({ "GET /v1/admin/users": () => fail(403, "FORBIDDEN") });
    renderWithClient(<UsersList />);
    expect(await screen.findByText("You don't have access")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("user detail", () => {
  it("shows the profile as plain text, roles, sessions and recent activity", async () => {
    renderWithClient(<UserDetail userId="u1" />);
    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeInTheDocument();
    expect(screen.getByText("<b>Engineer</b>")).toBeInTheDocument();
    expect(screen.getByText("support")).toBeInTheDocument();
    expect(screen.getByText("2 active sessions.")).toBeInTheDocument();
    expect(screen.getByText("user.suspend")).toBeInTheDocument();
  });

  it("suspend needs a reason, sends it once, and refreshes the user", async () => {
    let status = "ACTIVE";
    routes({
      "GET /v1/admin/users/{id}": () => ok(detail({ user: { ...detail().user, status } })),
      "POST /v1/admin/users/{id}/suspend": () => {
        status = "SUSPENDED";
        return ok({ id: "u1", status: "SUSPENDED", changed: true });
      },
    });
    renderWithClient(<UserDetail userId="u1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Suspend" }));
    const dialog = within(screen.getByRole("dialog"));
    const confirm = dialog.getByRole("button", { name: "Suspend" });
    expect(confirm).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Reason"), "chargeback fraud");
    await userEvent.click(confirm);
    await waitFor(() => expect(api.POST).toHaveBeenCalledTimes(1));
    expect(api.POST).toHaveBeenCalledWith("/v1/admin/users/{id}/suspend", { params: { path: { id: "u1" } }, body: { reason: "chargeback fraud" } });
    expect(await screen.findByRole("button", { name: "Unsuspend" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Member suspended.");
  });

  it("hides actions the member has no permission for", async () => {
    permissions = ["user.view"];
    renderWithClient(<UserDetail userId="u1" />);
    await screen.findByRole("heading", { name: "Ada Lovelace" });
    for (const name of ["Suspend", "Sign out everywhere", "Remove role support"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByLabelText("Add role")).not.toBeInTheDocument();
  });

  it("offers Unsuspend for a suspended member, with no reason box", async () => {
    routes({ "GET /v1/admin/users/{id}": () => ok(detail({ user: { ...detail().user, status: "SUSPENDED" } })), "POST /v1/admin/users/{id}/unsuspend": () => ok({ id: "u1", status: "ACTIVE", changed: true }) });
    renderWithClient(<UserDetail userId="u1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Unsuspend" }));
    expect(screen.queryByLabelText("Reason")).not.toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Unsuspend" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/users/{id}/unsuspend", { params: { path: { id: "u1" } } }));
  });

  it("revokes sessions after confirming and reports how many", async () => {
    routes({ "POST /v1/admin/users/{id}/revoke-sessions": () => ok({ id: "u1", revoked: 2 }) });
    renderWithClient(<UserDetail userId="u1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Sign out everywhere" }));
    expect(api.POST).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out everywhere" }));
    expect(await screen.findByText("Signed out 2 sessions.")).toBeInTheDocument();
  });

  it("adds a platform role chosen from the role list (organization roles are not offered) and removes one after confirming", async () => {
    routes({
      "POST /v1/admin/users/{id}/roles": () => ok({ id: "g2", userId: "u1", roleKey: "support", orgId: null, expiresAt: null, createdAt: "x" }, 201),
      "DELETE /v1/admin/users/{id}/roles/{userRoleId}": () => gone(),
    });
    renderWithClient(<UserDetail userId="u1" />);
    const select = await roleSelect();
    expect(within(select).getByRole("option", { name: "Support (support)" })).toBeInTheDocument();
    expect(within(select).queryByRole("option", { name: /Owner/ })).not.toBeInTheDocument();
    await userEvent.selectOptions(select, "support");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/users/{id}/roles", { params: { path: { id: "u1" } }, body: { roleKey: "support" } }));

    await userEvent.click(screen.getByRole("button", { name: "Remove role support" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Remove role" }));
    await waitFor(() => expect(api.DELETE).toHaveBeenCalledWith("/v1/admin/users/{id}/roles/{userRoleId}", { params: { path: { id: "u1", userRoleId: "g1" } } }));
  });

  it("shows the API's refusal when adding a role fails", async () => {
    routes({ "POST /v1/admin/users/{id}/roles": () => fail(409, "ROLE_ALREADY_GRANTED", null, "The member already holds this role") });
    renderWithClient(<UserDetail userId="u1" />);
    await userEvent.selectOptions(await roleSelect(), "support");
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The member already holds this role");
  });

  it("falls back to a typed role key when the member cannot read roles", async () => {
    permissions = ["user.view", "role.grant"];
    renderWithClient(<UserDetail userId="u1" />);
    const box = await screen.findByLabelText("Add role");
    expect(box.tagName).toBe("INPUT");
    expect(api.GET).not.toHaveBeenCalledWith("/v1/admin/roles");
  });
});
