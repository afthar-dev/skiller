import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));

import { course, fail, gone, ok, plan, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { CouponManager } from "./coupon-manager";

const coupon = (over: Record<string, unknown> = {}) => ({
  id: "k1",
  code: "SAVE20",
  kind: "PERCENT",
  value: "2000",
  fundedBy: "CREATOR",
  scope: "SELLER",
  ownerType: "USER",
  ownerId: "u1",
  itemType: null,
  itemId: null,
  maxUses: null,
  expiresAt: null,
  isActive: true,
  usedCount: 0,
  createdAt: "2026-11-01T00:00:00.000Z",
  ...over,
});

let coupons: ReturnType<typeof coupon>[] = [];
let subscription: unknown = { ...plan(1, 3), limits: { creator_coupons: true } };

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/coupons/mine": () => ok({ items: coupons, nextCursor: null }),
    "GET /v1/subscriptions/me": () => ok(subscription),
    "GET /v1/studio/courses": () => ok({ items: [course({ id: "c1", title: "Intro to Motion" })], nextCursor: null }),
    ...extra,
  });
}

const row = (code: string) => screen.getByText(code).closest("li") as HTMLElement;

beforeEach(() => {
  coupons = [coupon()];
  subscription = { ...plan(1, 3), limits: { creator_coupons: true } };
  routes();
});

describe("coupon list", () => {
  it("shows each coupon with its value, uses and state", async () => {
    coupons = [
      coupon(),
      coupon({ id: "k2", code: "FLAT50", kind: "FLAT", value: "5000", maxUses: 10, usedCount: 4, isActive: false, expiresAt: "2026-12-31T18:29:59.000Z" }),
      coupon({ id: "k3", code: "ONE", scope: "ITEM", itemType: "COURSE", itemId: "c1", kind: "PERCENT", value: "1250" }),
    ];
    routes();
    renderWithClient(<CouponManager />);
    expect(await screen.findByText("SAVE20")).toBeInTheDocument();
    expect(within(row("SAVE20")).getByText("20% off")).toBeInTheDocument();
    expect(within(row("FLAT50")).getByText("₹50 off")).toBeInTheDocument();
    expect(within(row("FLAT50")).getByText(/4 of 10 used/)).toBeInTheDocument();
    expect(within(row("FLAT50")).getByText("Off")).toBeInTheDocument();
    expect(within(row("ONE")).getByText("12.5% off")).toBeInTheDocument();
    expect(within(row("ONE")).getByText(/one course/i)).toBeInTheDocument();
  });

  it("offers Delete on a coupon nobody has used, and only a switch on one that was used", async () => {
    coupons = [coupon(), coupon({ id: "k2", code: "USED", usedCount: 3 })];
    routes();
    renderWithClient(<CouponManager />);
    await screen.findByText("USED");
    expect(within(row("SAVE20")).getByRole("button", { name: "Delete SAVE20" })).toBeInTheDocument();
    expect(within(row("USED")).queryByRole("button", { name: /Delete/ })).not.toBeInTheDocument();
    expect(within(row("USED")).getByText(/switch it off/i)).toBeInTheDocument();
    expect(within(row("USED")).getByRole("switch", { name: "USED is on" })).toBeInTheDocument();
  });

  it("deletes an unused coupon after asking", async () => {
    routes({ "DELETE /v1/coupons/mine/{id}": () => gone() });
    renderWithClient(<CouponManager />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete SAVE20" }));
    expect(api.DELETE).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(api.DELETE).toHaveBeenCalledWith("/v1/coupons/mine/{id}", { params: { path: { id: "k1" } } });
  });

  it("switches a coupon off with a PATCH and does not delete it", async () => {
    routes({ "PATCH /v1/coupons/mine/{id}": ({ body }) => ok(coupon({ isActive: (body as { isActive: boolean }).isActive })) });
    renderWithClient(<CouponManager />);
    await userEvent.click(await screen.findByRole("switch", { name: "SAVE20 is on" }));
    expect(api.PATCH).toHaveBeenCalledWith("/v1/coupons/mine/{id}", { params: { path: { id: "k1" } }, body: { isActive: false } });
    expect(api.DELETE).not.toHaveBeenCalled();
    expect(await screen.findByRole("switch", { name: "SAVE20 is off" })).toBeInTheDocument();
  });

  it("explains it when a delete is refused because the coupon was used meanwhile", async () => {
    routes({ "DELETE /v1/coupons/mine/{id}": () => fail(409, "COUPON_IN_USE", null, "This coupon has been used; switch it off with isActive=false instead") });
    renderWithClient(<CouponManager />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete SAVE20" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/switch it off/i);
  });

  it("shows an empty state", async () => {
    coupons = [];
    routes();
    renderWithClient(<CouponManager />);
    expect(await screen.findByText("No coupons yet")).toBeInTheDocument();
  });
});

describe("create a coupon", () => {
  it("sends a percent coupon as basis points with the optional limits", async () => {
    routes({ "POST /v1/coupons/mine": () => ok(coupon({ id: "k9", code: "WELCOME" }), 201) });
    renderWithClient(<CouponManager />);
    await userEvent.type(await screen.findByLabelText("Code"), "WELCOME");
    await userEvent.type(screen.getByLabelText("Percent off"), "12.5");
    await userEvent.type(screen.getByLabelText("Maximum uses (optional)"), "50");
    await userEvent.type(screen.getByLabelText("Last day (optional)"), "2026-12-31");
    await userEvent.click(screen.getByRole("button", { name: "Create coupon" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalled());
    expect(api.POST).toHaveBeenCalledWith("/v1/coupons/mine", {
      body: { code: "WELCOME", kind: "PERCENT", value: "1250", scope: "SELLER", maxUses: 50, expiresAt: "2026-12-31T18:29:59.000Z" },
    });
    expect(screen.getByLabelText("Code")).toHaveValue("");
  });

  it("sends an amount coupon in paise for one course", async () => {
    routes({ "POST /v1/coupons/mine": () => ok(coupon({ id: "k9" }), 201) });
    renderWithClient(<CouponManager />);
    await userEvent.type(await screen.findByLabelText("Code"), "FLAT100");
    await userEvent.selectOptions(screen.getByLabelText("Type"), "FLAT");
    await userEvent.type(screen.getByLabelText("Amount off (rupees)"), "100");
    await userEvent.selectOptions(screen.getByLabelText("Applies to"), "ITEM");
    await userEvent.selectOptions(await screen.findByLabelText("Course"), "c1");
    await userEvent.click(screen.getByRole("button", { name: "Create coupon" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalled());
    expect(api.POST).toHaveBeenCalledWith("/v1/coupons/mine", {
      body: { code: "FLAT100", kind: "FLAT", value: "10000", scope: "ITEM", itemType: "COURSE", itemId: "c1" },
    });
  });

  it("does not send a code that is too short or a value that is not a number", async () => {
    renderWithClient(<CouponManager />);
    await userEvent.type(await screen.findByLabelText("Code"), "ab");
    await userEvent.type(screen.getByLabelText("Percent off"), "lots");
    await userEvent.click(screen.getByRole("button", { name: "Create coupon" }));
    expect(screen.getByText(/3 to 32 characters/)).toBeInTheDocument();
    expect(screen.getByText(/number such as 20 or 12.5/i)).toBeInTheDocument();
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("puts the API's field messages beside the fields they belong to", async () => {
    routes({ "POST /v1/coupons/mine": () => fail(400, "VALIDATION_FAILED", { fields: { code: ["code must contain at least 3 characters"], value: ["a whole number as a string"], expiresAt: ["Invalid datetime"] } }) });
    renderWithClient(<CouponManager />);
    await userEvent.type(await screen.findByLabelText("Code"), "WELCOME");
    await userEvent.type(screen.getByLabelText("Percent off"), "20");
    await userEvent.click(screen.getByRole("button", { name: "Create coupon" }));
    expect(await screen.findByText("code must contain at least 3 characters")).toBeInTheDocument();
    expect(screen.getByText("a whole number as a string")).toBeInTheDocument();
    expect(screen.getByText("Invalid datetime")).toBeInTheDocument();
    expect(screen.getByLabelText("Code")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Code")).toHaveValue("WELCOME");
  });

  it("says when the code is taken, on the code field", async () => {
    routes({ "POST /v1/coupons/mine": () => fail(409, "COUPON_CODE_TAKEN") });
    renderWithClient(<CouponManager />);
    await userEvent.type(await screen.findByLabelText("Code"), "WELCOME");
    await userEvent.type(screen.getByLabelText("Percent off"), "20");
    await userEvent.click(screen.getByRole("button", { name: "Create coupon" }));
    expect(await screen.findByText(/already taken/i)).toBeInTheDocument();
    expect(screen.getByLabelText("Code")).toHaveAttribute("aria-invalid", "true");
  });

  it("shows the API's message for a combination it does not allow", async () => {
    routes({ "POST /v1/coupons/mine": () => fail(422, "COUPON_INVALID", null, "You can only create coupons for your own items") });
    renderWithClient(<CouponManager />);
    await userEvent.type(await screen.findByLabelText("Code"), "WELCOME");
    await userEvent.type(screen.getByLabelText("Percent off"), "20");
    await userEvent.click(screen.getByRole("button", { name: "Create coupon" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You can only create coupons for your own items");
  });

  it("points to the plans when the plan has no creator coupons, before and after trying", async () => {
    subscription = { ...plan(1, 3), limits: { creator_coupons: false } };
    routes();
    renderWithClient(<CouponManager />);
    expect(await screen.findByText(/does not include coupons/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/settings/plan");
    expect(screen.getByRole("button", { name: "Create coupon" })).toBeDisabled();
  });

  it("turns the API's plan refusal into the same prompt", async () => {
    routes({ "POST /v1/coupons/mine": () => fail(403, "ENTITLEMENT_LIMIT_REACHED", null, "Your plan does not include creator coupons") });
    renderWithClient(<CouponManager />);
    await userEvent.type(await screen.findByLabelText("Code"), "WELCOME");
    await userEvent.type(screen.getByLabelText("Percent off"), "20");
    await userEvent.click(screen.getByRole("button", { name: "Create coupon" }));
    expect(await screen.findByText(/does not include coupons/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See plans" })).toBeInTheDocument();
  });
});
