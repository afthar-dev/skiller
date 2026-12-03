import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

let permissions: string[] = [];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions } }) }));

let url = "/admin/refunds";
const push = vi.fn((next: string) => {
  url = next;
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => url.split("?")[0],
  useSearchParams: () => new URLSearchParams(url.split("?")[1] ?? ""),
}));

import { fail, gone, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { CouponsList } from "./coupons";
import { FinancePage } from "./finance";
import { OrdersList, SubscriptionsList } from "./lists";
import { PayoutAccountsList } from "./payout-accounts";
import { PayoutDetail, PayoutsList } from "./payouts";
import { PlansPage } from "./plans";
import { RefundsList } from "./refunds";

const refund = (over: Record<string, unknown> = {}) => ({ id: "rf1", orderId: "o1", status: "REQUESTED", amountPaise: "123456", currency: "INR", reason: "Course did not match", requestedBy: "u1", decidedBy: null, failureReason: null, createdAt: "2026-01-02T00:00:00.000Z", ...over });
const payout = (over: Record<string, unknown> = {}) => ({
  id: "po1", ownerType: "USER", ownerId: "u9", status: "REQUESTED", mode: "IMPS", amountPaise: "500000", tdsPaise: "5000", tdsBps: 100, netPaise: "495000", currency: "INR", utr: null, failureReason: null, requestedBy: "u9", approvedBy: null,
  createdAt: "2026-01-02T00:00:00.000Z", approvedAt: null, paidAt: null, destination: { vpa: "<b>x</b>@upi" }, ...over,
});

function routes(extra: Record<string, Handler> = {}) {
  wire(api, extra);
}

beforeEach(() => {
  url = "/admin/refunds";
  push.mockClear();
  permissions = ["billing.refund", "payout.approve", "wallet.view_any", "billing.plans.manage", "billing.coupons.manage", "finance.view", "finance.reconcile", "billing.view_any"];
});

describe("orders and subscriptions", () => {
  it("shows the API's amounts as given, with the filters from the url sent along", async () => {
    url = "/admin/orders?status=PAID&from=2026-01-01";
    routes({
      "GET /v1/admin/orders": () =>
        ok({
          items: [{ id: "o1", status: "PAID", currency: "INR", listPricePaise: "150000", discountPaise: "25000", totalPaise: "125000", couponCode: "WELCOME", razorpayOrderId: null, items: [], createdAt: "2026-01-02T00:00:00.000Z", paidAt: null, invoiceId: null, creditNoteId: null, refund: null, buyerId: "b1", sellerOwnerType: "USER", sellerOwnerId: "s1", commissionBps: 2000, razorpayPaymentId: "pay_1", fulfilmentFailedAt: null }],
          nextCursor: null,
        }),
    });
    renderWithClient(<OrdersList />);
    expect(await screen.findByText("₹1,250")).toBeInTheDocument();
    expect(screen.getByText("WELCOME: -₹250")).toBeInTheDocument();
    expect(screen.getByText("20%")).toBeInTheDocument();
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/orders", { params: { query: { status: "PAID", from: "2026-01-01" } } });
  });

  it("filtering writes the url and drops the cursor", async () => {
    url = "/admin/orders?cursor=abc";
    routes({ "GET /v1/admin/orders": () => ok({ items: [], nextCursor: null }) });
    renderWithClient(<OrdersList />);
    await userEvent.selectOptions(await screen.findByLabelText("Status"), "REFUNDED");
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(push).toHaveBeenCalledWith("/admin/orders?status=REFUNDED");
  });

  it("lists subscriptions", async () => {
    routes({
      "GET /v1/admin/subscriptions": () =>
        ok({ items: [{ id: "s1", ownerType: "USER", ownerId: "u1", status: "ACTIVE", plan: { key: "pro", name: "Pro", versionId: "v1", interval: "MONTH", pricePaise: "99900", commissionBps: 1000 }, currentPeriodEnd: null, cancelAtPeriodEnd: true, graceEndsAt: null, razorpaySubscriptionId: null, createdAt: "2026-01-01T00:00:00.000Z" }], nextCursor: null }),
    });
    renderWithClient(<SubscriptionsList />);
    expect(await screen.findByText("Pro (pro)")).toBeInTheDocument();
    expect(screen.getByText("₹999 / month")).toBeInTheDocument();
    expect(screen.getByText("Cancels at period end")).toBeInTheDocument();
  });
});

describe("refunds", () => {
  it("opens on the status the home tile links to", async () => {
    url = "/admin/refunds?status=REQUESTED";
    routes({ "GET /v1/admin/refunds": () => ok({ items: [refund()], nextCursor: null }) });
    renderWithClient(<RefundsList />);
    expect(await screen.findByText("₹1,234.56")).toBeInTheDocument();
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/refunds", { params: { query: { status: "REQUESTED" } } });
  });

  it("approves after confirming, with one request even when the button is pressed twice, and disabled while pending", async () => {
    let release: (v: unknown) => void = () => undefined;
    routes({
      "GET /v1/admin/refunds": () => ok({ items: [refund()], nextCursor: null }),
      "POST /v1/admin/refunds/{id}/approve": () => new Promise((r) => (release = r)),
    });
    renderWithClient(<RefundsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve refund rf1" }));
    expect(api.POST).not.toHaveBeenCalled();
    const confirm = within(screen.getByRole("dialog")).getByRole("button", { name: "Approve refund" });
    await userEvent.dblClick(confirm);
    expect(api.POST).toHaveBeenCalledTimes(1);
    expect(api.POST).toHaveBeenCalledWith("/v1/admin/refunds/{id}/approve", { params: { path: { id: "rf1" } } });
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Working" })).toBeDisabled();
    release(ok(refund({ status: "PROCESSING" })));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.POST).toHaveBeenCalledTimes(1);
  });

  it("shows the API's sentence when approval is refused and the refund stays", async () => {
    routes({
      "GET /v1/admin/refunds": () => ok({ items: [refund()], nextCursor: null }),
      "POST /v1/admin/refunds/{id}/approve": () => fail(409, "REFUND_NOT_PENDING", null, "This refund was already decided"),
    });
    renderWithClient(<RefundsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve refund rf1" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve refund" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This refund was already decided");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("after a lost connection a second press is one new request, which the API answers with the refund's real state", async () => {
    let calls = 0;
    routes({
      "GET /v1/admin/refunds": () => ok({ items: [refund()], nextCursor: null }),
      "POST /v1/admin/refunds/{id}/approve": () => {
        calls += 1;
        if (calls === 1) throw new TypeError("Failed to fetch");
        return fail(409, "REFUND_NOT_PENDING", null, "This refund was already decided");
      },
    });
    renderWithClient(<RefundsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve refund rf1" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve refund" }));
    await screen.findByRole("alert");
    expect(api.POST).toHaveBeenCalledTimes(1);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve refund" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("This refund was already decided"));
    expect(api.POST).toHaveBeenCalledTimes(2);
  });

  it("rejecting needs a reason, sent verbatim as the note", async () => {
    routes({
      "GET /v1/admin/refunds": () => ok({ items: [refund()], nextCursor: null }),
      "POST /v1/admin/refunds/{id}/reject": () => ok(refund({ status: "REJECTED" })),
    });
    renderWithClient(<RefundsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Reject refund rf1" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Reject refund" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText(/Reason for the buyer/), "Outside the 7 day window");
    await userEvent.click(dialog.getByRole("button", { name: "Reject refund" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/refunds/{id}/reject", { params: { path: { id: "rf1" } }, body: { note: "Outside the 7 day window" } }));
  });

  it("has no decision buttons without billing.refund, and none for a decided refund", async () => {
    permissions = ["billing.view_any"];
    routes({ "GET /v1/admin/refunds": () => ok({ items: [refund(), refund({ id: "rf2", status: "PROCESSED" })], nextCursor: null }) });
    renderWithClient(<RefundsList />);
    await screen.findAllByText("₹1,234.56");
    expect(screen.queryByRole("button", { name: /refund rf/ })).not.toBeInTheDocument();
  });

  it("shows no access for a 403", async () => {
    routes({ "GET /v1/admin/refunds": () => fail(403, "FORBIDDEN") });
    renderWithClient(<RefundsList />);
    expect(await screen.findByText("You don't have access")).toBeInTheDocument();
  });
});

describe("payouts", () => {
  it("lists with amounts as given and links to the detail page", async () => {
    url = "/admin/payouts?status=REQUESTED";
    routes({ "GET /v1/admin/payouts": () => ok({ items: [payout()], nextCursor: null }) });
    renderWithClient(<PayoutsList />);
    expect(await screen.findByText("₹5,000")).toBeInTheDocument();
    expect(screen.getByText("₹4,950")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "po1" })).toHaveAttribute("href", "/admin/payouts/po1");
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/payouts", { params: { query: { status: "REQUESTED" } } });
  });

  it("approves once per confirm and stays disabled while pending", async () => {
    let release: (v: unknown) => void = () => undefined;
    routes({
      "GET /v1/admin/payouts": () => ok({ items: [payout()], nextCursor: null }),
      "POST /v1/admin/payouts/{id}/approve": () => new Promise((r) => (release = r)),
    });
    renderWithClient(<PayoutsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve payout po1" }));
    const confirm = within(screen.getByRole("dialog")).getByRole("button", { name: "Approve payout" });
    await userEvent.dblClick(confirm);
    expect(api.POST).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Working" })).toBeDisabled();
    release(ok(payout({ status: "APPROVED" })));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("rejecting needs a reason and sends it as the note", async () => {
    routes({
      "GET /v1/admin/payouts": () => ok({ items: [payout()], nextCursor: null }),
      "POST /v1/admin/payouts/{id}/reject": () => ok(payout({ status: "REJECTED" })),
    });
    renderWithClient(<PayoutsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Reject payout po1" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Reject payout" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText("Reason"), "Bank details look wrong");
    await userEvent.click(dialog.getByRole("button", { name: "Reject payout" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/payouts/{id}/reject", { params: { path: { id: "po1" } }, body: { note: "Bank details look wrong" } }));
  });

  it("resolves a payout under review with an outcome and a required note", async () => {
    routes({
      "GET /v1/admin/payouts/{id}": () => ok(payout({ status: "MANUAL_REVIEW" })),
      "POST /v1/admin/payouts/{id}/resolve": () => ok(payout({ status: "PAID" })),
    });
    renderWithClient(<PayoutDetail payoutId="po1" />);
    expect(await screen.findByText("<b>x</b>@upi", { exact: false })).toBeInTheDocument(); // destination shown as text
    await userEvent.click(screen.getByRole("button", { name: "Resolve payout po1" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Resolve payout" })).toBeDisabled();
    await userEvent.selectOptions(dialog.getByLabelText("Outcome"), "RETURNED");
    await userEvent.type(dialog.getByLabelText("Note"), "Bank confirmed the transfer bounced");
    await userEvent.click(dialog.getByRole("button", { name: "Resolve payout" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/payouts/{id}/resolve", { params: { path: { id: "po1" } }, body: { outcome: "RETURNED", note: "Bank confirmed the transfer bounced" } }));
  });

  describe("manual payouts", () => {
    const manual = (over: Record<string, unknown> = {}) =>
      payout({ status: "APPROVED", method: "MANUAL", approvedBy: "fin1", destination: { type: "BANK", ifsc: "HDFC0001234", accountLast4: "9012", vpaMasked: null, status: "VERIFIED", source: "MANUAL", reviewFlag: null, transferDetailsAvailable: true }, ...over });
    const details = { payoutId: "po1", method: "MANUAL", type: "BANK", holderName: "Asha Rao", ifsc: "HDFC0001234", accountNumber: "123456789012", vpa: null, netPaise: "495000", mode: "IMPS" };

    it("the list shows the method and an approved manual payout as waiting for the transfer", async () => {
      routes({ "GET /v1/admin/payouts": () => ok({ items: [manual(), payout({ id: "po2", method: "RAZORPAYX" })], nextCursor: null }) });
      renderWithClient(<PayoutsList />);
      expect(await screen.findByText("Awaiting transfer")).toBeInTheDocument();
      expect(screen.getByText("Manual")).toBeInTheDocument();
      expect(screen.getByText("RazorpayX")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Mark payout po1 paid" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Mark payout po1 failed" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Mark payout po2 paid" })).not.toBeInTheDocument();
    });

    it("the detail shows the seller's full transfer details from the API, for an approved manual payout", async () => {
      routes({ "GET /v1/admin/payouts/{id}": () => ok(manual()), "GET /v1/admin/payouts/{id}/transfer-details": () => ok(details) });
      renderWithClient(<PayoutDetail payoutId="po1" />);
      const section = await screen.findByRole("region", { name: "Transfer details" });
      expect(await within(section).findByText("123456789012")).toBeInTheDocument();
      expect(within(section).getByText("Asha Rao")).toBeInTheDocument();
      expect(within(section).getByText("HDFC0001234")).toBeInTheDocument();
      expect(within(section).getByText("₹4,950")).toBeInTheDocument();
      expect(api.GET).toHaveBeenCalledWith("/v1/admin/payouts/{id}/transfer-details", { params: { path: { id: "po1" } } });
    });

    it("does not ask for transfer details without payout.approve or for a RazorpayX payout", async () => {
      permissions = ["wallet.view_any"];
      routes({ "GET /v1/admin/payouts/{id}": () => ok(manual()) });
      const { unmount } = renderWithClient(<PayoutDetail payoutId="po1" />);
      expect(await screen.findByText("Awaiting transfer")).toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Transfer details" })).not.toBeInTheDocument();
      unmount();
      permissions = ["wallet.view_any", "payout.approve"];
      routes({ "GET /v1/admin/payouts/{id}": () => ok(payout({ status: "APPROVED", method: "RAZORPAYX" })) });
      renderWithClient(<PayoutDetail payoutId="po1" />);
      expect(await screen.findByText("RazorpayX")).toBeInTheDocument();
      expect(api.GET).not.toHaveBeenCalledWith("/v1/admin/payouts/{id}/transfer-details", expect.anything());
    });

    it("mark paid needs the UTR, sends it trimmed with the optional note, once", async () => {
      routes({
        "GET /v1/admin/payouts": () => ok({ items: [manual()], nextCursor: null }),
        "POST /v1/admin/payouts/{id}/mark-paid": () => ok(manual({ status: "PAID", utr: "UTR000111222" })),
      });
      renderWithClient(<PayoutsList />);
      await userEvent.click(await screen.findByRole("button", { name: "Mark payout po1 paid" }));
      const dialog = within(screen.getByRole("dialog"));
      expect(dialog.getByRole("button", { name: "Mark paid" })).toBeDisabled();
      await userEvent.type(dialog.getByLabelText("Bank / UPI reference (UTR)"), "  UTR000111222 ");
      await userEvent.type(dialog.getByLabelText(/^Note/), "From HDFC current");
      await userEvent.dblClick(dialog.getByRole("button", { name: "Mark paid" }));
      await waitFor(() =>
        expect(api.POST).toHaveBeenCalledWith("/v1/admin/payouts/{id}/mark-paid", { params: { path: { id: "po1" } }, body: { utr: "UTR000111222", note: "From HDFC current" } }),
      );
      expect(api.POST).toHaveBeenCalledTimes(1);
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    });

    it("mark paid by the approver shows the maker-checker message and keeps the dialog open", async () => {
      routes({
        "GET /v1/admin/payouts": () => ok({ items: [manual()], nextCursor: null }),
        "POST /v1/admin/payouts/{id}/mark-paid": () => fail(403, "PAYOUT_SELF_SETTLEMENT"),
      });
      renderWithClient(<PayoutsList />);
      await userEvent.click(await screen.findByRole("button", { name: "Mark payout po1 paid" }));
      const dialog = within(screen.getByRole("dialog"));
      await userEvent.type(dialog.getByLabelText("Bank / UPI reference (UTR)"), "UTR000111222");
      await userEvent.click(dialog.getByRole("button", { name: "Mark paid" }));
      expect(await dialog.findByRole("alert")).toHaveTextContent("Someone other than the person who approved this payout must confirm it.");
    });

    it("mark failed needs a note", async () => {
      routes({
        "GET /v1/admin/payouts": () => ok({ items: [manual()], nextCursor: null }),
        "POST /v1/admin/payouts/{id}/mark-failed": () => ok(manual({ status: "FAILED" })),
      });
      renderWithClient(<PayoutsList />);
      await userEvent.click(await screen.findByRole("button", { name: "Mark payout po1 failed" }));
      const dialog = within(screen.getByRole("dialog"));
      expect(dialog.getByRole("button", { name: "Mark failed" })).toBeDisabled();
      await userEvent.type(dialog.getByLabelText("Note"), "Account closed");
      await userEvent.click(dialog.getByRole("button", { name: "Mark failed" }));
      await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/payouts/{id}/mark-failed", { params: { path: { id: "po1" } }, body: { note: "Account closed" } }));
    });
  });

  it("offers no decisions without payout.approve", async () => {
    permissions = ["wallet.view_any"];
    routes({ "GET /v1/admin/payouts": () => ok({ items: [payout()], nextCursor: null }) });
    renderWithClient(<PayoutsList />);
    await screen.findByText("₹5,000");
    expect(screen.queryByRole("button", { name: /payout po1/ })).not.toBeInTheDocument();
  });
});

describe("payout accounts", () => {
  const account = (over: Record<string, unknown> = {}) => ({ id: "pa1", type: "BANK", status: "VERIFIED", holderName: "Ada Lovelace", ifsc: "HDFC0001", accountLast4: "1234", vpaMasked: null, panLast4: "567F", panNameMatch: false, failureReason: null, verifiedAt: null, cooldownEndsAt: "2026-01-01T00:00:00.000Z", underReview: true, createdAt: "2026-01-01T00:00:00.000Z", ownerType: "USER", ownerId: "u9", reviewFlag: "NAME_MISMATCH", ...over });

  it("honors ?flagged=true (the notification link) by asking the API for held accounts only, and can switch back to all", async () => {
    url = "/admin/payout-accounts?flagged=true";
    routes({ "GET /v1/admin/payout-accounts": () => ok({ items: [account()], nextCursor: null }) });
    renderWithClient(<PayoutAccountsList />);
    await screen.findByText("Bank HDFC0001 ••••1234");
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/payout-accounts", { params: { query: { flagged: "true" } } });
    await userEvent.click(screen.getByRole("button", { name: "Show all accounts" }));
    expect(push).toHaveBeenCalledWith("/admin/payout-accounts");
  });

  it("clears a flag after a confirm, with an optional note", async () => {
    routes({
      "GET /v1/admin/payout-accounts": () => ok({ items: [account(), account({ id: "pa2", holderName: "Grace", reviewFlag: null })], nextCursor: null }),
      "POST /v1/admin/payout-accounts/{id}/clear-flag": () => ok(account({ reviewFlag: null })),
    });
    renderWithClient(<PayoutAccountsList />);
    expect((await screen.findAllByText("Bank HDFC0001 ••••1234")).length).toBe(2);
    expect(screen.queryByRole("button", { name: "Clear flag on Grace" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Clear flag on Ada Lovelace" }));
    await userEvent.type(within(screen.getByRole("dialog")).getByLabelText(/Note/), "Checked the PAN card");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Clear flag" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/payout-accounts/{id}/clear-flag", { params: { path: { id: "pa1" } }, body: { flag: "NAME_MISMATCH", note: "Checked the PAN card" } }));
  });
});

describe("plans", () => {
  const version = (over: Record<string, unknown> = {}) => ({ id: "v1", planId: "p1", pricePaise: "99900", currency: "INR", interval: "MONTH", commissionBps: 1000, limits: { max_published_courses: 10, storage_gb: null, reels_per_day: 5, analytics_level: "standard", creator_coupons: true, org_seats: null }, createdAt: "2026-01-01T00:00:00.000Z", ...over });
  const planList = { items: [{ id: "p1", key: "pro", name: "Pro", audience: "CREATOR", isActive: true, versions: [version()] }] };

  it("lists plans with their versions", async () => {
    routes({ "GET /v1/admin/plans": () => ok(planList) });
    renderWithClient(<PlansPage />);
    expect(await screen.findByText(/₹999 \/ month · commission 10%/)).toBeInTheDocument();
    expect(screen.getByText(/storage No limit GB/)).toBeInTheDocument();
  });

  it("a new version starts from the latest and sends the whole version", async () => {
    routes({ "GET /v1/admin/plans": () => ok(planList), "POST /v1/admin/plans/{id}/versions": () => ok(version({ id: "v2", pricePaise: "129900" }), 201) });
    renderWithClient(<PlansPage />);
    await userEvent.click(await screen.findByRole("button", { name: "New version of Pro" }));
    const dialog = within(screen.getByRole("dialog"));
    const price = dialog.getByLabelText(/Price in paise/);
    await userEvent.clear(price);
    await userEvent.type(price, "129900");
    await userEvent.click(dialog.getByRole("button", { name: "Add version" }));
    await waitFor(() =>
      expect(api.POST).toHaveBeenCalledWith("/v1/admin/plans/{id}/versions", {
        params: { path: { id: "p1" } },
        body: { pricePaise: "129900", interval: "MONTH", commissionBps: 1000, limits: { max_published_courses: 10, storage_gb: null, reels_per_day: 5, org_seats: null, analytics_level: "standard", creator_coupons: true } },
      }),
    );
  });

  it("shows the API's validation under each field", async () => {
    routes({
      "GET /v1/admin/plans": () => ok(planList),
      "POST /v1/admin/plans/{id}/versions": () => fail(400, "VALIDATION_FAILED", { fields: { commissionBps: ["Number must be at most 10000"], "limits.storage_gb": ["Expected a whole number"] } }),
    });
    renderWithClient(<PlansPage />);
    await userEvent.click(await screen.findByRole("button", { name: "New version of Pro" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Add version" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(await dialog.findByText("Number must be at most 10000")).toBeInTheDocument();
    expect(dialog.getByText("Expected a whole number")).toBeInTheDocument();
    expect(dialog.getByLabelText(/Commission in basis points/)).toHaveAttribute("aria-invalid", "true");
    expect(dialog.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("catches a bad number before sending", async () => {
    routes({ "GET /v1/admin/plans": () => ok(planList) });
    renderWithClient(<PlansPage />);
    await userEvent.click(await screen.findByRole("button", { name: "New version of Pro" }));
    const dialog = within(screen.getByRole("dialog"));
    const storage = dialog.getByLabelText(/Storage in GB/);
    await userEvent.type(storage, "lots");
    await userEvent.click(dialog.getByRole("button", { name: "Add version" }));
    expect(await dialog.findByText(/Storage: a whole number/)).toBeInTheDocument();
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("creates a plan with its first version", async () => {
    routes({ "GET /v1/admin/plans": () => ok({ items: [] }), "POST /v1/admin/plans": () => ok(planList.items[0], 201) });
    renderWithClient(<PlansPage />);
    await userEvent.click(await screen.findByRole("button", { name: "New plan" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText(/^Key/), "growth");
    await userEvent.type(dialog.getByLabelText("Name"), "Growth");
    await userEvent.type(dialog.getByLabelText(/Price in paise/), "49900");
    await userEvent.type(dialog.getByLabelText(/Commission in basis points/), "1500");
    await userEvent.click(dialog.getByRole("button", { name: "Create plan" }));
    await waitFor(() =>
      expect(api.POST).toHaveBeenCalledWith("/v1/admin/plans", {
        body: { key: "growth", name: "Growth", audience: "CREATOR", version: { pricePaise: "49900", interval: "MONTH", commissionBps: 1500, limits: { max_published_courses: null, storage_gb: null, reels_per_day: null, org_seats: null, analytics_level: "basic", creator_coupons: false } } },
      }),
    );
  });

  it("hides the plan buttons without billing.plans.manage", async () => {
    permissions = [];
    routes({ "GET /v1/admin/plans": () => ok(planList) });
    renderWithClient(<PlansPage />);
    await screen.findByText("Pro");
    expect(screen.queryByRole("button", { name: "New plan" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /New version/ })).not.toBeInTheDocument();
  });
});

describe("coupons", () => {
  const coupon = (over: Record<string, unknown> = {}) => ({ id: "cp1", code: "WELCOME", kind: "PERCENT", value: "2000", fundedBy: "PLATFORM", scope: "ALL", ownerType: null, ownerId: null, itemType: null, itemId: null, maxUses: 100, expiresAt: null, isActive: true, usedCount: 3, createdAt: "2026-01-01T00:00:00.000Z", ...over });

  it("lists coupons with the discount read from the API's value", async () => {
    routes({ "GET /v1/admin/coupons": () => ok({ items: [coupon(), coupon({ id: "cp2", code: "FLAT50", kind: "FLAT", value: "5000", maxUses: null, isActive: false })], nextCursor: null }) });
    renderWithClient(<CouponsList />);
    expect(await screen.findByText("20% off")).toBeInTheDocument();
    expect(screen.getByText("₹50 off")).toBeInTheDocument();
    expect(screen.getByText("3 of 100")).toBeInTheDocument();
  });

  it("creates a coupon", async () => {
    routes({ "GET /v1/admin/coupons": () => ok({ items: [], nextCursor: null }), "POST /v1/admin/coupons": () => ok(coupon(), 201) });
    renderWithClient(<CouponsList />);
    await userEvent.click(await screen.findByRole("button", { name: "New coupon" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("Code"), "SPRING");
    await userEvent.type(dialog.getByLabelText(/Value in basis points/), "1500");
    await userEvent.click(dialog.getByRole("button", { name: "Create coupon" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/coupons", { body: { code: "SPRING", kind: "PERCENT", value: "1500", scope: "ALL" } }));
  });

  it("switches off after a confirm", async () => {
    routes({ "GET /v1/admin/coupons": () => ok({ items: [coupon()], nextCursor: null }), "PATCH /v1/admin/coupons/{id}": () => ok(coupon({ isActive: false })) });
    renderWithClient(<CouponsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Switch off WELCOME" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Switch off" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/admin/coupons/{id}", { params: { path: { id: "cp1" } }, body: { isActive: false } }));
  });

  it("deleting a used coupon shows the API's refusal and keeps it", async () => {
    routes({
      "GET /v1/admin/coupons": () => ok({ items: [coupon()], nextCursor: null }),
      "DELETE /v1/admin/coupons/{id}": () => fail(409, "COUPON_IN_USE", null, "This coupon has been used; switch it off instead"),
    });
    renderWithClient(<CouponsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete WELCOME" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete coupon" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This coupon has been used; switch it off instead");
  });

  it("deletes an unused coupon", async () => {
    routes({ "GET /v1/admin/coupons": () => ok({ items: [coupon({ usedCount: 0 })], nextCursor: null }), "DELETE /v1/admin/coupons/{id}": () => gone() });
    renderWithClient(<CouponsList />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete WELCOME" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Delete coupon" }));
    await waitFor(() => expect(api.DELETE).toHaveBeenCalledWith("/v1/admin/coupons/{id}", { params: { path: { id: "cp1" } } }));
  });
});

describe("finance", () => {
  const summary = { from: "2026-01-01", to: "2026-01-31", currency: "INR", gmvPaise: "98765432", orderCount: 12, platformRevenuePaise: "1000000", taxPayablePaise: "180000", refundsProcessedPaise: "50000", refundCount: 1, payoutsPaidPaise: "700000", payoutsPaidCount: 2, payoutsPendingPaise: "30000", payoutsPendingCount: 1, payoutsAwaitingTransferPaise: "20000", payoutsAwaitingTransferCount: 1, activePaidSubscribers: 7 };
  const run = { id: "rr1", date: "2026-01-30", status: "MISMATCH", details: { note: "<script>x</script>" }, startedAt: "2026-01-31T02:00:00.000Z", finishedAt: "2026-01-31T02:01:00.000Z" };

  it("shows the summary as the API's strings and the reconciliation details as text", async () => {
    url = "/admin/finance?from=2026-01-01&to=2026-01-31";
    routes({ "GET /v1/admin/finance/summary": () => ok(summary), "GET /v1/admin/finance/reconciliation": () => ok({ items: [run], nextCursor: null }) });
    renderWithClient(<FinancePage />);
    expect(await screen.findByText("₹9,87,654.32")).toBeInTheDocument();
    expect(screen.getByText("12 orders")).toBeInTheDocument();
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/finance/summary", { params: { query: { from: "2026-01-01", to: "2026-01-31" } } });
    expect(await screen.findByText("Mismatch")).toBeInTheDocument();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText(/<script>x<\/script>/)).toBeInTheDocument();
  });

  it("shows manual payouts waiting for a bank transfer", async () => {
    routes({ "GET /v1/admin/finance/summary": () => ok(summary), "GET /v1/admin/finance/reconciliation": () => ok({ items: [], nextCursor: null }) });
    renderWithClient(<FinancePage />);
    const tile = (await screen.findByText("Awaiting bank transfer")).parentElement!;
    expect(within(tile).getByText("₹200")).toBeInTheDocument();
    expect(within(tile).getByText("1 manual payouts")).toBeInTheDocument();
  });

  it("renders negative platform revenue and tax (net movement) with a minus sign instead of crashing", async () => {
    routes({ "GET /v1/admin/finance/summary": () => ok({ ...summary, platformRevenuePaise: "-5000", taxPayablePaise: "-180000" }), "GET /v1/admin/finance/reconciliation": () => ok({ items: [], nextCursor: null }) });
    renderWithClient(<FinancePage />);
    expect(await screen.findByText("-₹50")).toBeInTheDocument();
    expect(screen.getByText("-₹1,800")).toBeInTheDocument();
  });

  it("runs a reconciliation only after confirming, once", async () => {
    routes({
      "GET /v1/admin/finance/summary": () => ok(summary),
      "GET /v1/admin/finance/reconciliation": () => ok({ items: [], nextCursor: null }),
      "POST /v1/admin/finance/reconciliation/run": () => ok(run),
    });
    renderWithClient(<FinancePage />);
    await userEvent.click(await screen.findByRole("button", { name: "Run reconciliation" }));
    expect(api.POST).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole("dialog"));
    const day = dialog.getByLabelText("Day");
    await userEvent.clear(day);
    await userEvent.type(day, "2026-01-30");
    await userEvent.dblClick(dialog.getByRole("button", { name: "Run reconciliation" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/finance/reconciliation/run", { body: { date: "2026-01-30" } }));
    expect(api.POST).toHaveBeenCalledTimes(1);
  });

  it("cannot run without finance.reconcile", async () => {
    permissions = ["finance.view"];
    routes({ "GET /v1/admin/finance/summary": () => ok(summary), "GET /v1/admin/finance/reconciliation": () => ok({ items: [], nextCursor: null }) });
    renderWithClient(<FinancePage />);
    await screen.findByText("₹9,87,654.32");
    expect(screen.queryByRole("button", { name: "Run reconciliation" })).not.toBeInTheDocument();
  });
});
