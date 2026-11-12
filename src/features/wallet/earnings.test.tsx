import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  let n = 0;
  return { ...actual, newIdempotencyKey: () => `key-${++n}`, api };
});
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { EarningsPage } from "./earnings-page";

const wallet = (over: Record<string, unknown> = {}) => ({
  currency: "INR",
  balances: { available: "1234567", pending: "50000", payoutLocked: "25000" },
  lifetimeEarnedPaise: "9876500",
  lifetimeWithdrawnPaise: "500000",
  minPayoutPaise: "50000",
  tdsBps: 100,
  ...over,
});

const account = (over: Record<string, unknown> = {}) => ({
  id: "a1",
  type: "BANK",
  status: "VERIFIED",
  holderName: "Ada Lovelace",
  ifsc: "HDFC0001234",
  accountLast4: "9012",
  vpaMasked: null,
  panLast4: "234F",
  panNameMatch: true,
  failureReason: null,
  verifiedAt: "2026-10-01T00:00:00.000Z",
  cooldownEndsAt: "2026-10-02T00:00:00.000Z",
  underReview: false,
  createdAt: "2026-10-01T00:00:00.000Z",
  ...over,
});

const payout = (over: Record<string, unknown> = {}) => ({
  id: "p1",
  ownerType: "USER",
  ownerId: "u1",
  status: "REQUESTED",
  mode: "IMPS",
  amountPaise: "100000",
  tdsPaise: "1000",
  tdsBps: 100,
  netPaise: "99000",
  currency: "INR",
  utr: null,
  failureReason: null,
  requestedBy: "u1",
  approvedBy: null,
  createdAt: "2026-11-01T10:00:00.000Z",
  approvedAt: null,
  paidAt: null,
  destination: null,
  ...over,
});

const line = (over: Record<string, unknown> = {}) => ({
  id: "l1",
  kind: "PENDING",
  amountPaise: "40000",
  refType: "ORDER",
  refId: "o1",
  description: "sale",
  createdAt: "2026-11-02T10:00:00.000Z",
  ...over,
});

let data = wallet();
let current: ReturnType<typeof account> | null = account();
let payouts: ReturnType<typeof payout>[] = [];
let lines: ReturnType<typeof line>[] = [];

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/wallet/me": () => ok(data),
    "GET /v1/wallet/payout-account": () => ok({ account: current }),
    "GET /v1/wallet/payouts": () => ok({ items: payouts, nextCursor: null }),
    "GET /v1/wallet/ledger": () => ok({ items: lines, nextCursor: null }),
    ...extra,
  });
}

const payoutCalls = () => api.POST.mock.calls.filter((c) => c[0] === "/v1/wallet/payouts");
const keyOf = (n: number) => (payoutCalls()[n][1] as { headers: Record<string, string> }).headers["Idempotency-Key"];

async function withdraw(amount: string) {
  await userEvent.clear(await screen.findByLabelText("Amount to withdraw (rupees)"));
  await userEvent.type(screen.getByLabelText("Amount to withdraw (rupees)"), amount);
  await userEvent.click(screen.getByRole("button", { name: "Withdraw" }));
}

beforeEach(() => {
  sessionStorage.clear();
  data = wallet();
  current = account();
  payouts = [];
  lines = [];
  routes();
});

describe("balances", () => {
  it("shows the API's amounts as they are and adds nothing up", async () => {
    renderWithClient(<EarningsPage />);
    expect(within(await screen.findByRole("group", { name: "Available" })).getByText("₹12,345.67")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "Pending" })).getByText("₹500")).toBeInTheDocument();
    expect(within(screen.getByRole("group", { name: "In payout" })).getByText("₹250")).toBeInTheDocument();
    expect(screen.getByText(/₹98,765 earned/)).toBeInTheDocument();
    expect(screen.getByText(/₹5,000 withdrawn/)).toBeInTheDocument();
    // 12,345.67 + 500 + 250 would be 13,095.67: no total is shown.
    expect(screen.queryByText(/13,095/)).not.toBeInTheDocument();
  });

  it("shows a negative available balance with its sign", async () => {
    data = wallet({ balances: { available: "-5000", pending: "0", payoutLocked: "0" } });
    routes();
    renderWithClient(<EarningsPage />);
    expect(within(await screen.findByRole("group", { name: "Available" })).getByText("-₹50")).toBeInTheDocument();
  });

  it("shows the error with a retry when the wallet cannot load", async () => {
    routes({ "GET /v1/wallet/me": () => fail(500, "INTERNAL") });
    renderWithClient(<EarningsPage />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});

describe("payouts and ledger lists", () => {
  it("shows every payout status in words, with the UTR or the reason", async () => {
    payouts = [
      payout({ id: "p1", status: "REQUESTED" }),
      payout({ id: "p2", status: "APPROVED" }),
      payout({ id: "p3", status: "PROCESSING" }),
      payout({ id: "p4", status: "PAID", utr: "UTR123456", paidAt: "2026-11-03T10:00:00.000Z" }),
      payout({ id: "p5", status: "REJECTED" }),
      payout({ id: "p6", status: "REVERSED" }),
      payout({ id: "p7", status: "FAILED", failureReason: "Account closed" }),
      payout({ id: "p8", status: "MANUAL_REVIEW" }),
    ];
    routes();
    renderWithClient(<EarningsPage />);
    const list = await screen.findByRole("list", { name: "Payouts" });
    const items = within(list).getAllByRole("listitem");
    expect(items.map((i) => within(i).getByTestId("payout-status").textContent)).toEqual(["Requested", "Approved", "Processing", "Paid", "Rejected", "Reversed", "Failed", "Under review"]);
    expect(items[3]).toHaveTextContent("UTR123456");
    expect(items[6]).toHaveTextContent("Account closed");
    expect(items[0]).toHaveTextContent("₹1,000");
    expect(items[0]).toHaveTextContent("₹10");
    expect(items[0]).toHaveTextContent("₹990");
  });

  it("says when there are no payouts or ledger lines yet", async () => {
    renderWithClient(<EarningsPage />);
    expect(await screen.findByText("No payouts yet")).toBeInTheDocument();
    expect(screen.getByText("No earnings yet")).toBeInTheDocument();
  });

  it("lists ledger lines with their signed amounts and kind", async () => {
    lines = [line(), line({ id: "l2", kind: "PAYOUT_LOCKED", amountPaise: "-40000", description: "payout" })];
    routes();
    renderWithClient(<EarningsPage />);
    const list = await screen.findByRole("list", { name: "Ledger" });
    const items = within(list).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("₹400");
    expect(items[0]).toHaveTextContent("Pending");
    expect(items[1]).toHaveTextContent("-₹400");
    expect(items[1]).toHaveTextContent("In payout");
  });
});

describe("withdraw", () => {
  it("sends the amount in paise with an Idempotency-Key and shows the payout", async () => {
    routes({ "POST /v1/wallet/payouts": () => ok(payout({ amountPaise: "100000" }), 201) });
    renderWithClient(<EarningsPage />);
    await withdraw("1000");
    expect(payoutCalls()).toHaveLength(1);
    expect(payoutCalls()[0][1]).toEqual({ body: { amountPaise: "100000" }, headers: { "Idempotency-Key": "key-1" } });
    expect(await screen.findByText(/Withdrawal requested/)).toHaveTextContent("₹1,000");
  });

  it("does not send an amount that is not rupees", async () => {
    renderWithClient(<EarningsPage />);
    await withdraw("lots");
    expect(await screen.findByText(/Enter an amount in rupees/)).toBeInTheDocument();
    await withdraw("0");
    expect(payoutCalls()).toHaveLength(0);
  });

  it("sends one request for a double tap", async () => {
    let release: (v: unknown) => void = () => {};
    routes({ "POST /v1/wallet/payouts": () => new Promise((resolve) => (release = resolve)) });
    renderWithClient(<EarningsPage />);
    await userEvent.type(await screen.findByLabelText("Amount to withdraw (rupees)"), "1000");
    await userEvent.dblClick(screen.getByRole("button", { name: "Withdraw" }));
    expect(payoutCalls()).toHaveLength(1);
    release(ok(payout(), 201));
    await screen.findByText(/Withdrawal requested/);
  });

  it("reuses the attempt key after a network error and after a server error", async () => {
    const results = [new TypeError("Failed to fetch"), fail(503, "SERVICE_UNAVAILABLE"), ok(payout(), 201)];
    routes({
      "POST /v1/wallet/payouts": () => {
        const next = results.shift();
        if (next instanceof Error) throw next;
        return next;
      },
    });
    renderWithClient(<EarningsPage />);
    await withdraw("1000");
    await screen.findByText(/could not reach the server/i);
    await userEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await waitFor(() => expect(payoutCalls()).toHaveLength(2));
    await userEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await screen.findByText(/Withdrawal requested/);
    expect(payoutCalls()).toHaveLength(3);
    expect(keyOf(0)).toBe(keyOf(1));
    expect(keyOf(1)).toBe(keyOf(2));
  });

  it("keeps the attempt key when the member leaves the page and comes back to retry after a dropped response", async () => {
    const results = [new TypeError("Failed to fetch"), ok(payout(), 201)];
    routes({
      "POST /v1/wallet/payouts": () => {
        const next = results.shift();
        if (next instanceof Error) throw next;
        return next;
      },
    });
    const first = renderWithClient(<EarningsPage />);
    await withdraw("1000");
    await screen.findByText(/could not reach the server/i);
    first.unmount();
    // Nothing but the key is kept: no amount, no account, no payout
    const stored = Object.values(sessionStorage).join(" ");
    expect(stored).toContain(keyOf(0));
    expect(stored).not.toMatch(/100000|1000|ifsc|account/i);
    renderWithClient(<EarningsPage />);
    await withdraw("1000");
    await screen.findByText(/Withdrawal requested/);
    expect(payoutCalls()).toHaveLength(2);
    expect(keyOf(1)).toBe(keyOf(0));
    // and once it went through, the next withdrawal is a new attempt
    expect(Object.keys(sessionStorage)).toHaveLength(0);
  });

  it("makes a new attempt key after the API refuses with a 4xx", async () => {
    const results = [fail(409, "INSUFFICIENT_BALANCE", null, "Not enough available balance"), ok(payout(), 201)];
    routes({ "POST /v1/wallet/payouts": () => results.shift() });
    renderWithClient(<EarningsPage />);
    await withdraw("1000");
    expect(await screen.findByText("Not enough available balance")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await screen.findByText(/Withdrawal requested/);
    expect(keyOf(0)).not.toBe(keyOf(1));
  });

  it("starts a new request with a new key after one went through", async () => {
    routes({ "POST /v1/wallet/payouts": () => ok(payout(), 201) });
    renderWithClient(<EarningsPage />);
    await withdraw("1000");
    await screen.findByText(/Withdrawal requested/);
    await withdraw("1000");
    await waitFor(() => expect(payoutCalls()).toHaveLength(2));
    expect(keyOf(0)).not.toBe(keyOf(1));
  });

  it("shows the API's minimum, from its error", async () => {
    routes({ "POST /v1/wallet/payouts": () => fail(422, "PAYOUT_BELOW_MINIMUM", { minPaise: "50000" }, "The amount is below the minimum payout") });
    renderWithClient(<EarningsPage />);
    await withdraw("10");
    expect(await screen.findByText("The amount is below the minimum payout. The minimum is ₹500.")).toBeInTheDocument();
  });

  it("shows the API's message and limit for a UPI payout above its maximum", async () => {
    current = account({ type: "UPI", ifsc: null, accountLast4: null, vpaMasked: "ad***@okhdfc" });
    routes({ "POST /v1/wallet/payouts": () => fail(422, "PAYOUT_ABOVE_UPI_LIMIT", { maxPaise: "10000000" }, "This amount is above the UPI limit; use a bank account for larger payouts") });
    renderWithClient(<EarningsPage />);
    await withdraw("200000");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This amount is above the UPI limit; use a bank account for larger payouts");
    expect(alert).toHaveTextContent("₹1,00,000");
  });

  it("disables Withdraw with the API's reason when the payout account is under review", async () => {
    routes({ "POST /v1/wallet/payouts": () => fail(409, "PAYOUT_ACCOUNT_UNDER_REVIEW", null, "Your payout account is under review; payouts resume once our team has checked it") });
    renderWithClient(<EarningsPage />);
    await withdraw("1000");
    const button = screen.getByRole("button", { name: "Withdraw" });
    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getAllByText("Your payout account is under review; payouts resume once our team has checked it").length).toBeGreaterThan(0);
    expect(button).toHaveAccessibleDescription(/under review/);
    expect(payoutCalls()).toHaveLength(1);
  });

  it.each([
    ["no account", null, /add a payout account/i],
    ["an account still being verified", account({ status: "PENDING" }), /still being verified/i],
    ["an account that failed verification", account({ status: "FAILED", failureReason: "Name mismatch" }), /Name mismatch/],
    ["an account under review", account({ underReview: true }), /under review/i],
    ["an account in its cooldown", account({ cooldownEndsAt: "2099-01-01T00:00:00.000Z" }), /paused until/i],
  ])("disables Withdraw with the reason for %s", async (_name, acct, reason) => {
    current = acct;
    routes();
    renderWithClient(<EarningsPage />);
    const button = await screen.findByRole("button", { name: "Withdraw" });
    await waitFor(() => expect(button).toBeDisabled());
    expect(button).toHaveAccessibleDescription(reason);
  });
});

describe("payout account", () => {
  it("shows the account masked, as the API returned it", async () => {
    renderWithClient(<EarningsPage />);
    const card = await screen.findByRole("region", { name: "Payout account" });
    expect(within(card).getByText(/Ada Lovelace/)).toBeInTheDocument();
    expect(within(card).getByText(/9012/)).toBeInTheDocument();
    expect(within(card).getByText(/HDFC0001234/)).toBeInTheDocument();
    expect(within(card).getByText(/234F/)).toBeInTheDocument();
    expect(within(card).getByText("Verified")).toBeInTheDocument();
  });

  async function fillBank() {
    await userEvent.type(await screen.findByLabelText("IFSC"), "hdfc0004321");
    await userEvent.type(screen.getByLabelText("Account number"), "998877665544");
    await userEvent.type(screen.getByLabelText("Name on the account"), "Ada Lovelace");
    await userEvent.type(screen.getByLabelText("PAN"), "abcde1234f");
  }

  it("sends the details once, shows only the masked result and clears the form", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const logs = [vi.spyOn(console, "log"), vi.spyOn(console, "info"), vi.spyOn(console, "warn"), vi.spyOn(console, "error"), vi.spyOn(console, "debug")];
    routes({ "PUT /v1/wallet/payout-account": () => ok(account({ id: "a2", status: "PENDING", accountLast4: "5544", ifsc: "HDFC0004321", cooldownEndsAt: "2099-01-01T00:00:00.000Z" })) });
    renderWithClient(<EarningsPage />);
    await fillBank();
    await userEvent.click(screen.getByRole("button", { name: "Save payout account" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalled());
    expect(api.PUT).toHaveBeenCalledWith("/v1/wallet/payout-account", {
      body: { type: "BANK", pan: "ABCDE1234F", bank: { ifsc: "HDFC0004321", accountNumber: "998877665544", holderName: "Ada Lovelace" } },
    });
    const card = screen.getByRole("region", { name: "Payout account" });
    expect(await within(card).findByText(/5544/)).toBeInTheDocument();
    expect(within(card).getByText("Pending")).toBeInTheDocument();
    // The form is empty again and nothing typed is on the page, in storage or in the console.
    expect(screen.getByLabelText("Account number")).toHaveValue("");
    expect(screen.getByLabelText("PAN")).toHaveValue("");
    expect(document.body.textContent).not.toContain("998877665544");
    expect(document.body.textContent).not.toContain("ABCDE1234F");
    expect(setItem).not.toHaveBeenCalled();
    for (const spy of logs) expect(JSON.stringify(spy.mock.calls)).not.toMatch(/998877665544|ABCDE1234F/);
    vi.restoreAllMocks();
  });

  it("sends a UPI id", async () => {
    routes({ "PUT /v1/wallet/payout-account": () => ok(account({ type: "UPI", vpaMasked: "ad***@okhdfc", ifsc: null, accountLast4: null })) });
    renderWithClient(<EarningsPage />);
    await userEvent.selectOptions(await screen.findByLabelText("Pay out to"), "UPI");
    await userEvent.type(screen.getByLabelText("UPI id"), "ada@okhdfc");
    await userEvent.type(screen.getByLabelText("PAN"), "ABCDE1234F");
    await userEvent.click(screen.getByRole("button", { name: "Save payout account" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledWith("/v1/wallet/payout-account", { body: { type: "UPI", pan: "ABCDE1234F", upi: { vpa: "ada@okhdfc" } } }));
  });

  it("names the fields that are wrong without sending", async () => {
    renderWithClient(<EarningsPage />);
    await userEvent.type(await screen.findByLabelText("PAN"), "nope");
    await userEvent.click(screen.getByRole("button", { name: "Save payout account" }));
    expect(screen.getByText(/10 characters such as ABCDE1234F/)).toBeInTheDocument();
    expect(screen.getByText(/11 character IFSC/)).toBeInTheDocument();
    expect(api.PUT).not.toHaveBeenCalled();
  });

  it("shows the provider's refusal and keeps the form to fix", async () => {
    routes({ "PUT /v1/wallet/payout-account": () => fail(422, "PAYOUT_ACCOUNT_REJECTED", null, "The payout provider did not accept these account details; check them and try again") });
    renderWithClient(<EarningsPage />);
    await fillBank();
    await userEvent.click(screen.getByRole("button", { name: "Save payout account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("did not accept these account details");
    expect(screen.getByLabelText("IFSC")).toHaveValue("hdfc0004321");
  });
});
