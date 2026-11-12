import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
const openRazorpaySubscription = vi.hoisted(() => vi.fn());
vi.mock("@/lib/razorpay/open", () => ({ openRazorpaySubscription: (...a: unknown[]) => openRazorpaySubscription(...a) }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { displayName: "Ada" }, user: { email: "ada@example.com" } } }) }));

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { PlanPage } from "./plan-page";

const limits = (over: Record<string, unknown> = {}) => ({ max_published_courses: 3, storage_gb: 5, reels_per_day: 3, analytics_level: "basic", creator_coupons: false, org_seats: null, max_active_gigs: 5, ...over });
const version = (id: string, interval: "MONTH" | "YEAR", pricePaise: string, commissionBps: number, lim = limits()) => ({
  id,
  planId: "p",
  pricePaise,
  currency: "INR",
  interval,
  commissionBps,
  limits: lim,
  createdAt: "2026-01-01T00:00:00.000Z",
});

const plans = () => ({
  items: [
    { id: "pl-free", key: "free", name: "Free", audience: "CREATOR", isActive: true, versions: [version("v-free", "MONTH", "0", 2000)] },
    {
      id: "pl-pro",
      key: "pro",
      name: "Pro",
      audience: "CREATOR",
      isActive: true,
      versions: [
        version("v-pro-m", "MONTH", "99900", 1000, limits({ max_published_courses: 20, storage_gb: 50, analytics_level: "standard", creator_coupons: true })),
        version("v-pro-y", "YEAR", "999000", 1000, limits({ max_published_courses: 20, storage_gb: 50, analytics_level: "standard", creator_coupons: true })),
      ],
    },
    { id: "pl-org", key: "org_starter", name: "Org Starter", audience: "ORG", isActive: true, versions: [version("v-org", "MONTH", "199900", 500)] },
  ],
});

const mine = (over: Record<string, unknown> = {}) => ({
  subscriptionId: null,
  plan: { key: "free", versionId: "v-free", commissionBps: 2000 },
  status: "ACTIVE",
  currentPeriodEnd: null,
  cancelAtPeriodEnd: false,
  graceEndsAt: null,
  scheduledPlanVersionId: null,
  limits: limits(),
  usage: {
    max_published_courses: { used: 2, limit: 3, unit: "count" },
    storage_gb: { used: 1073741824, limit: 5368709120, unit: "bytes" },
    reels_per_day: { used: 0, limit: 3, unit: "count" },
    org_seats: { used: 0, limit: null, unit: "count" },
    max_active_gigs: { used: 1, limit: null, unit: "count" },
  },
  ...over,
});

const paid = (over: Record<string, unknown> = {}) =>
  mine({ subscriptionId: "s1", plan: { key: "pro", versionId: "v-pro-m", commissionBps: 1000 }, currentPeriodEnd: "2026-12-12T00:00:00.000Z", limits: limits({ max_published_courses: 20, creator_coupons: true }), ...over });

let current: ReturnType<typeof mine> = mine();

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/plans": () => ok(plans()),
    "GET /v1/subscriptions/me": () => ok(current),
    ...extra,
  });
}

const card = (name: string) => screen.getByRole("group", { name });

beforeEach(() => {
  current = mine();
  openRazorpaySubscription.mockReset();
  routes();
});

describe("current plan and usage", () => {
  it("shows the plan, what is used against each limit and the renewal date", async () => {
    current = paid({ usage: mine().usage });
    renderWithClient(<PlanPage />);
    const here = await screen.findByRole("region", { name: "Your plan" });
    expect(within(here).getByText("Pro")).toBeInTheDocument();
    expect(within(here).getByText(/renews on 12 December 2026/i)).toBeInTheDocument();
    expect(within(here).getByText("Published courses")).toBeInTheDocument();
    expect(within(here).getByText("2 of 3")).toBeInTheDocument();
    expect(within(here).getByText("1 GB of 5 GB")).toBeInTheDocument();
    expect(within(here).getByText("1 of unlimited")).toBeInTheDocument();
    expect(within(here).queryByText(/seats/i)).not.toBeInTheDocument();
  });

  it("shows only creator plans, with the API's prices and the interval switch", async () => {
    renderWithClient(<PlanPage />);
    await screen.findByRole("group", { name: "Pro" });
    expect(screen.queryByRole("group", { name: "Org Starter" })).not.toBeInTheDocument();
    expect(within(card("Pro")).getByText("₹999")).toBeInTheDocument();
    expect(within(card("Pro")).getByText(/per month/)).toBeInTheDocument();
    expect(within(card("Free")).getByText("₹0")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Yearly" }));
    expect(within(card("Pro")).getByText("₹9,990")).toBeInTheDocument();
    expect(within(card("Pro")).getByText(/per year/)).toBeInTheDocument();
    // Free has no yearly version: it keeps its one price.
    expect(within(card("Free")).getByText("₹0")).toBeInTheDocument();
  });

  it("marks the current plan and shows the fee and limits the API gives", async () => {
    renderWithClient(<PlanPage />);
    await screen.findByRole("group", { name: "Pro" });
    expect(within(card("Free")).getByText("Your plan")).toBeInTheDocument();
    expect(within(card("Free")).queryByRole("button")).not.toBeInTheDocument();
    expect(within(card("Pro")).getByText(/Platform fee 10%/)).toBeInTheDocument();
    expect(within(card("Pro")).getByText(/20 published courses/)).toBeInTheDocument();
    expect(within(card("Pro")).getByText(/Creator coupons/)).toBeInTheDocument();
  });

  it("says plans are for creators when the member is not one", async () => {
    routes({ "GET /v1/subscriptions/me": () => fail(403, "CREATOR_REQUIRED") });
    renderWithClient(<PlanPage />);
    expect(await screen.findByText(/plans are for creators/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Become a creator" })).toHaveAttribute("href", "/settings/creator");
  });
});

describe("upgrade", () => {
  const started = { subscriptionId: "s9", razorpaySubscriptionId: "sub_R9", keyId: "rzp_test" };

  it("starts a subscription checkout from Free and opens Razorpay with the API's subscription id", async () => {
    let calls = 0;
    routes({
      "POST /v1/subscriptions/checkout": () => ok(started, 201),
      "GET /v1/subscriptions/me": () => ok(++calls > 1 ? paid({ plan: { key: "pro", versionId: "v-pro-m", commissionBps: 1000 } }) : mine()),
    });
    openRazorpaySubscription.mockResolvedValue({ razorpay_payment_id: "pay_1", razorpay_subscription_id: "sub_R9", razorpay_signature: "sig" });
    renderWithClient(<PlanPage />);
    await userEvent.click(await within(await screen.findByRole("group", { name: "Pro" })).findByRole("button", { name: "Choose Pro" }));
    await waitFor(() => expect(openRazorpaySubscription).toHaveBeenCalled());
    expect(api.POST).toHaveBeenCalledWith("/v1/subscriptions/checkout", { body: { planVersionId: "v-pro-m" } });
    expect(openRazorpaySubscription).toHaveBeenCalledWith(started, { name: "Ada", email: "ada@example.com" });
    expect(await screen.findByText(/You are now on Pro/)).toBeInTheDocument();
  });

  it("sends the yearly version when Yearly is chosen", async () => {
    routes({ "POST /v1/subscriptions/checkout": () => ok(started, 201) });
    openRazorpaySubscription.mockResolvedValue("dismissed");
    renderWithClient(<PlanPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Yearly" }));
    await userEvent.click(within(card("Pro")).getByRole("button", { name: "Choose Pro" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/subscriptions/checkout", { body: { planVersionId: "v-pro-y" } }));
  });

  it("uses the change route when the member already has a subscription row (Free has one), and pays the same way", async () => {
    current = mine({ subscriptionId: "s0" });
    routes({ "POST /v1/subscriptions/{id}/change": () => ok({ effective: "ON_PAYMENT", ...started }) });
    openRazorpaySubscription.mockResolvedValue("dismissed");
    renderWithClient(<PlanPage />);
    await userEvent.click(within(await screen.findByRole("group", { name: "Pro" })).getByRole("button", { name: "Choose Pro" }));
    await waitFor(() => expect(openRazorpaySubscription).toHaveBeenCalledWith(started, expect.anything()));
    expect(api.POST).toHaveBeenCalledWith("/v1/subscriptions/{id}/change", { params: { path: { id: "s0" } }, body: { planVersionId: "v-pro-m" } });
    expect(api.POST).not.toHaveBeenCalledWith("/v1/subscriptions/checkout", expect.anything());
  });

  it("does not claim the plan changed when the Razorpay window is closed", async () => {
    routes({ "POST /v1/subscriptions/checkout": () => ok(started, 201) });
    openRazorpaySubscription.mockResolvedValue("dismissed");
    renderWithClient(<PlanPage />);
    await userEvent.click(await within(await screen.findByRole("group", { name: "Pro" })).findByRole("button", { name: "Choose Pro" }));
    expect(await screen.findByText(/If you completed the payment, your plan updates within a few minutes/)).toBeInTheDocument();
    expect(screen.queryByText(/You are now on/)).not.toBeInTheDocument();
  });

  it("shows the API's reason when the plan cannot be bought", async () => {
    routes({ "POST /v1/subscriptions/checkout": () => fail(409, "ALREADY_SUBSCRIBED", null, "You are already on this plan") });
    renderWithClient(<PlanPage />);
    await userEvent.click(await within(await screen.findByRole("group", { name: "Pro" })).findByRole("button", { name: "Choose Pro" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You are already on this plan");
    expect(openRazorpaySubscription).not.toHaveBeenCalled();
  });

  it("tells the member to fix a failed payment before changing plan", async () => {
    current = paid({ status: "PAST_DUE", graceEndsAt: "2026-11-20T00:00:00.000Z" });
    routes();
    renderWithClient(<PlanPage />);
    expect(await screen.findByText(/last payment did not go through/i)).toHaveTextContent("20 November 2026");
    expect(within(card("Free")).getByRole("button", { name: "Switch to Free" })).toBeDisabled();
  });
});

describe("cancel and downgrade", () => {
  it("asks first and names the date the plan runs until, then shows it will end", async () => {
    current = paid();
    routes({ "POST /v1/subscriptions/{id}/cancel": () => ok(paid({ cancelAtPeriodEnd: true })) });
    renderWithClient(<PlanPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel plan" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("12 December 2026");
    expect(api.POST).not.toHaveBeenCalledWith("/v1/subscriptions/{id}/cancel", expect.anything());
    await userEvent.click(within(dialog).getByRole("button", { name: "Cancel at the end of the period" }));
    expect(api.POST).toHaveBeenCalledWith("/v1/subscriptions/{id}/cancel", { params: { path: { id: "s1" } } });
    expect(await screen.findByText(/Your plan ends on 12 December 2026/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel plan" })).not.toBeInTheDocument();
  });

  it("keeps the plan when the member backs out", async () => {
    current = paid();
    renderWithClient(<PlanPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel plan" }));
    await userEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Keep my plan" }));
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("has nothing to cancel on the Free plan", async () => {
    renderWithClient(<PlanPage />);
    await screen.findByRole("region", { name: "Your plan" });
    expect(screen.queryByRole("button", { name: "Cancel plan" })).not.toBeInTheDocument();
  });

  it("schedules a downgrade for the period end and shows it as scheduled, without opening a payment", async () => {
    current = paid();
    routes({
      "POST /v1/subscriptions/{id}/change": () => ok({ effective: "AT_PERIOD_END", subscriptionId: "s1", scheduledPlanVersionId: "v-free", effectiveAt: "2026-12-12T00:00:00.000Z" }),
    });
    renderWithClient(<PlanPage />);
    await userEvent.click(await within(await screen.findByRole("group", { name: "Free" })).findByRole("button", { name: "Switch to Free" }));
    expect(api.POST).toHaveBeenCalledWith("/v1/subscriptions/{id}/change", { params: { path: { id: "s1" } }, body: { planVersionId: "v-free" } });
    expect(await screen.findByText(/changes to Free on 12 December 2026/)).toBeInTheDocument();
    expect(openRazorpaySubscription).not.toHaveBeenCalled();
  });

  it("words Monthly to Yearly on the same plan as a switch at the end of the period, which pays nothing now", async () => {
    current = paid();
    routes({
      "POST /v1/subscriptions/{id}/change": () => ok({ effective: "AT_PERIOD_END", subscriptionId: "s1", scheduledPlanVersionId: "v-pro-y", effectiveAt: "2026-12-12T00:00:00.000Z" }),
    });
    renderWithClient(<PlanPage />);
    await screen.findByRole("group", { name: "Pro" });
    await userEvent.click(screen.getByRole("button", { name: "Yearly" }));
    expect(within(card("Pro")).queryByRole("button", { name: "Switch to Pro" })).not.toBeInTheDocument();
    await userEvent.click(within(card("Pro")).getByRole("button", { name: "Switch to yearly at the end of this period" }));
    expect(api.POST).toHaveBeenCalledWith("/v1/subscriptions/{id}/change", { params: { path: { id: "s1" } }, body: { planVersionId: "v-pro-y" } });
    expect(await screen.findByText(/changes to Pro on 12 December 2026/)).toBeInTheDocument();
    expect(openRazorpaySubscription).not.toHaveBeenCalled();
  });

  it("shows a downgrade the API already holds as scheduled", async () => {
    current = paid({ scheduledPlanVersionId: "v-free" });
    routes();
    renderWithClient(<PlanPage />);
    expect(await screen.findByText(/changes to Free on 12 December 2026/)).toBeInTheDocument();
    expect(within(card("Free")).getByText("Scheduled")).toBeInTheDocument();
    expect(within(card("Free")).queryByRole("button")).not.toBeInTheDocument();
  });
});
