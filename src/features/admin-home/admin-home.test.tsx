import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
let permissions: string[] = [];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions } }) }));

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { AdminHome } from "./admin-home";

const items = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i) }));
function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/admin/courses/review-queue": () => ok({ items: items(3), nextCursor: null }),
    "GET /v1/admin/moderation/reports": () => ok({ items: items(100), nextCursor: "more" }),
    "GET /v1/admin/refunds": () => ok({ items: items(0), nextCursor: null }),
    "GET /v1/admin/payouts": () => ok({ items: items(2), nextCursor: null }),
    "GET /v1/admin/analytics/overview": () =>
      ok({ from: "2026-10-15", to: "2026-11-13", days: 30, dataThrough: "2026-11-12", metrics: [{ key: "gmv", label: "Gross sales", group: "sales", unit: "paise", aggregation: "sum", approximate: false, value: "1234500", asOf: null }, { key: "signups", label: "Sign-ups", group: "users", unit: "count", aggregation: "sum", approximate: false, value: 42, asOf: null }] }),
    ...extra,
  });
}

beforeEach(() => {
  permissions = ["course.review", "moderation.review", "billing.refund", "payout.approve", "wallet.view_any", "analytics.view"];
  routes();
});

describe("admin home", () => {
  it("counts each queue and links to it", async () => {
    renderWithClient(<AdminHome />);
    const review = await screen.findByRole("link", { name: /Courses to review/ });
    expect(review).toHaveAttribute("href", "/admin/courses/review");
    expect(await screen.findByText("3")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open reports/ })).toHaveAttribute("href", "/admin/moderation");
    expect(await screen.findByText("100+")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Refunds to decide/ })).toHaveAttribute("href", "/admin/refunds?status=REQUESTED");
    expect(screen.getByRole("link", { name: /Payouts to decide/ })).toHaveAttribute("href", "/admin/payouts?status=REQUESTED");
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/refunds", { params: { query: { limit: 100, status: "REQUESTED" } } });
  });

  it("shows overview tiles with money as the API's paise string formatted", async () => {
    renderWithClient(<AdminHome />);
    expect(await screen.findByText("Gross sales")).toBeInTheDocument();
    expect(screen.getByText("₹12,345")).toBeInTheDocument();
    expect(screen.getByText("42")).toBeInTheDocument();
  });

  it("shows only the tiles the member may act on and asks the API for nothing else", async () => {
    permissions = ["moderation.review"];
    renderWithClient(<AdminHome />);
    await screen.findByRole("link", { name: /Open reports/ });
    expect(screen.queryByRole("link", { name: /Courses to review/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Overview", { selector: "h2" })).not.toBeInTheDocument();
    expect(api.GET).not.toHaveBeenCalledWith("/v1/admin/refunds", expect.anything());
    expect(api.GET).not.toHaveBeenCalledWith("/v1/admin/analytics/overview", expect.anything());
  });

  it("says No access on a tile whose queue answers 403, without breaking the rest", async () => {
    routes({ "GET /v1/admin/courses/review-queue": () => fail(403, "FORBIDDEN") });
    renderWithClient(<AdminHome />);
    expect(await screen.findByText("No access")).toBeInTheDocument();
    expect(await screen.findByText("100+")).toBeInTheDocument();
  });
});
