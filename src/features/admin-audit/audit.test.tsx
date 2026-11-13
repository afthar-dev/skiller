import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions: ["audit.view"] } }) }));
let url = "/admin/audit";
const push = vi.fn((next: string) => {
  url = next;
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => url.split("?")[0],
  useSearchParams: () => new URLSearchParams(url.split("?")[1] ?? ""),
}));

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { AuditLog, DeadOutbox } from "./audit-log";

const entry = (over: Record<string, unknown> = {}) => ({
  id: "a1", actorId: "u-admin", action: "role.update", targetType: "role", targetId: "r1",
  before: { name: "Old <b>name</b>", permissionKeys: ["a"] }, after: { name: "New", permissionKeys: ["a", "b"] }, ip: "10.0.0.1", requestId: "req-9", createdAt: "2026-11-05T09:00:00.000Z", ...over,
});

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/admin/audit": () => ok({ items: [entry()], nextCursor: null }),
    "GET /v1/admin/outbox/dead": () => ok({ items: [{ id: "e1", type: "email.send", payload: { to: "x@example.com", html: "<img src=x onerror=alert(1)>" }, attempts: 5, lastError: "SMTP 550", createdAt: "2026-11-01T00:00:00.000Z", deadAt: "2026-11-02T00:00:00.000Z" }], nextCursor: null }),
    ...extra,
  });
}

beforeEach(() => {
  url = "/admin/audit";
  push.mockClear();
  routes();
});

describe("audit log", () => {
  it("pretty-prints before and after as text, never as markup", async () => {
    renderWithClient(<AuditLog />);
    await screen.findByText("role.update");
    const pre = screen.getAllByText(/Old <b>name<\/b>/)[0];
    expect(pre.tagName).toBe("PRE");
    expect(pre.querySelector("b")).toBeNull();
    expect(pre.textContent).toContain('"permissionKeys": [\n    "a"\n  ]');
    expect(screen.getByText(/IP 10\.0\.0\.1 · request req-9/)).toBeInTheDocument();
  });

  it("says when nothing was recorded before or after", async () => {
    routes({ "GET /v1/admin/audit": () => ok({ items: [entry({ before: null, after: null })], nextCursor: null }) });
    renderWithClient(<AuditLog />);
    expect(await screen.findByText("No before or after recorded.")).toBeInTheDocument();
  });

  it("reads its filters and cursor from the url and sends them to the API", async () => {
    url = "/admin/audit?actorId=u-admin&targetType=role&cursor=c3";
    renderWithClient(<AuditLog />);
    await screen.findByText("role.update");
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/audit", { params: { query: { cursor: "c3", actorId: "u-admin", targetType: "role" } } });
    expect(screen.getByLabelText("Actor id")).toHaveValue("u-admin");
    expect(screen.getByLabelText("Target type")).toHaveValue("role");
  });

  it("writes a filter into the url and drops the cursor", async () => {
    url = "/admin/audit?cursor=c3&targetType=role";
    renderWithClient(<AuditLog />);
    await screen.findByText("role.update");
    await userEvent.type(screen.getByLabelText("Target id"), " r1 ");
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(push).toHaveBeenCalledWith("/admin/audit?targetType=role&targetId=r1");
  });

  it("filters by action and date range: from the url to the API, and from the form back to the url", async () => {
    url = "/admin/audit?action=user.suspend&from=2026-11-01&to=2026-11-05";
    renderWithClient(<AuditLog />);
    await screen.findByText("role.update");
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/audit", { params: { query: { action: "user.suspend", from: "2026-11-01", to: "2026-11-05" } } });
    expect(screen.getByLabelText("Action")).toHaveValue("user.suspend");
    expect(screen.getByLabelText("From")).toHaveValue("2026-11-01");
    expect(screen.getByLabelText("To")).toHaveValue("2026-11-05");

    const to = screen.getByLabelText("To");
    await userEvent.clear(to);
    await userEvent.type(to, "2026-11-09");
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(push).toHaveBeenCalledWith("/admin/audit?action=user.suspend&from=2026-11-01&to=2026-11-09");
  });

  it("shows an error with a retry, not rows, when the API refuses the range", async () => {
    url = "/admin/audit?from=2026-11-09&to=2026-11-01";
    routes({ "GET /v1/admin/audit": () => fail(400, "VALIDATION_FAILED", { fields: { from: ["from must not be after to"] } }, "from must not be after to") });
    renderWithClient(<AuditLog />);
    expect(await screen.findByRole("button", { name: /try again|retry/i })).toBeInTheDocument();
  });

  it("refuses a backwards date range with a message by the dates, and sends nothing", async () => {
    renderWithClient(<AuditLog />);
    await screen.findByText("role.update");
    await userEvent.type(screen.getByLabelText("From"), "2026-11-09");
    await userEvent.type(screen.getByLabelText("To"), "2026-11-01");
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(screen.getByRole("alert")).toHaveTextContent("From must not be after To.");
    expect(push).not.toHaveBeenCalled();
    expect(screen.getByRole("table", { name: "Audit log" })).toBeInTheDocument();
  });

  it("offers to clear filters when they match nothing", async () => {
    url = "/admin/audit?actorId=nobody";
    routes({ "GET /v1/admin/audit": () => ok({ items: [], nextCursor: null }) });
    renderWithClient(<AuditLog />);
    await userEvent.click(await screen.findByRole("button", { name: "Clear filters" }));
    expect(push).toHaveBeenCalledWith("/admin/audit");
  });

  it("shows no access for a 403", async () => {
    routes({ "GET /v1/admin/audit": () => fail(403, "FORBIDDEN") });
    renderWithClient(<AuditLog />);
    expect(await screen.findByText("You don't have access")).toBeInTheDocument();
  });
});

describe("dead outbox", () => {
  it("lists dead events with the payload as text", async () => {
    url = "/admin/outbox";
    renderWithClient(<DeadOutbox />);
    const row = (await screen.findByText("email.send")).closest("tr") as HTMLElement;
    expect(within(row).getByText("SMTP 550")).toBeInTheDocument();
    const pre = within(row).getByText(/onerror/);
    expect(pre.tagName).toBe("PRE");
    expect(pre.querySelector("img")).toBeNull();
  });

  it("shows the empty state", async () => {
    routes({ "GET /v1/admin/outbox/dead": () => ok({ items: [], nextCursor: null }) });
    renderWithClient(<DeadOutbox />);
    expect(await screen.findByText("No dead events")).toBeInTheDocument();
  });
});
