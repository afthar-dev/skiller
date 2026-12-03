import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The real API client with only the network replaced: the step-up dialog is the client's answer to 403 STEP_UP_REQUIRED, so these tests
// check that the payout calls reach it and are sent again, unchanged, once the code is verified.
import { setAccessToken, setStepUpHandler } from "@/lib/api";
import { PayoutAccountCard } from "./payout-account";
import type { PayoutAccount, Wallet } from "./types";
import { WithdrawCard } from "./withdraw-card";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const stepUp = () => json(403, { error: { code: "STEP_UP_REQUIRED", message: "m", details: null }, requestId: "r1" });

type Seen = { method: string; path: string; key: string | null; body: string };
let seen: Seen[];

function route(handler: (s: Seen, n: number) => Response) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const s: Seen = { method: req.method, path: new URL(req.url).pathname, key: req.headers.get("idempotency-key"), body: await req.clone().text() };
      seen.push(s);
      return handler(s, seen.filter((x) => x.method === s.method && x.path === s.path).length);
    }),
  );
}

const wallet = { currency: "INR", balances: { available: "500000", pending: "0", payoutLocked: "0" }, lifetimeEarnedPaise: "0", lifetimeWithdrawnPaise: "0", minPayoutPaise: "50000", tdsBps: 100 } as Wallet;
const account = (over: Partial<PayoutAccount> = {}): PayoutAccount => ({
  id: "a1",
  type: "BANK",
  status: "VERIFIED",
  holderName: "Ada",
  ifsc: "HDFC0001234",
  accountLast4: "9012",
  vpaMasked: null,
  panLast4: "234F",
  panNameMatch: true,
  failureReason: null,
  verifiedAt: null,
  cooldownEndsAt: "2026-01-01T00:00:00.000Z",
  underReview: false,
  source: "RAZORPAYX",
  createdAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

const renderWithClient = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(() => {
  seen = [];
  setAccessToken("token");
});
afterEach(() => {
  vi.unstubAllGlobals();
  setStepUpHandler(async () => false);
});

describe("step-up on payout calls", () => {
  it("asks for the code on a withdrawal and sends the same request, with the same key, after it", async () => {
    const handler = vi.fn(async () => true);
    setStepUpHandler(handler);
    const payout = { id: "p1", status: "REQUESTED", amountPaise: "100000", tdsPaise: "1000", tdsBps: 100, netPaise: "99000", mode: "IMPS" };
    route((_s, n) => (n === 1 ? stepUp() : json(201, payout)));
    renderWithClient(<WithdrawCard wallet={wallet} account={account()} />);
    await userEvent.type(screen.getByLabelText("Amount to withdraw (rupees)"), "1000");
    await userEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(await screen.findByText(/Withdrawal requested/)).toBeInTheDocument();
    expect(handler).toHaveBeenCalledTimes(1);
    const posts = seen.filter((s) => s.method === "POST" && s.path === "/v1/wallet/payouts");
    expect(posts).toHaveLength(2);
    expect(posts[0].key).toBeTruthy();
    expect(posts[1].key).toBe(posts[0].key);
    expect(posts[1].body).toBe(posts[0].body);
    expect(JSON.parse(posts[0].body)).toEqual({ amountPaise: "100000" });
  });

  it("tells the member when the code was not verified, and sends nothing more", async () => {
    setStepUpHandler(async () => false);
    route(() => stepUp());
    renderWithClient(<WithdrawCard wallet={wallet} account={account()} />);
    await userEvent.type(screen.getByLabelText("Amount to withdraw (rupees)"), "1000");
    await userEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/verify your email code/i);
    expect(seen).toHaveLength(1);
  });

  it("asks for the code when the payout account is saved, and repeats the same body after it", async () => {
    const handler = vi.fn(async () => true);
    setStepUpHandler(handler);
    route((_s, n) => (n === 1 ? stepUp() : json(200, account({ id: "a2", status: "PENDING", accountLast4: "5544" }))));
    renderWithClient(<PayoutAccountCard account={null} />);
    await userEvent.type(screen.getByLabelText("IFSC"), "HDFC0004321");
    await userEvent.type(screen.getByLabelText("Account number"), "998877665544");
    await userEvent.type(screen.getByLabelText("Name on the account"), "Ada Lovelace");
    await userEvent.type(screen.getByLabelText("PAN"), "ABCDE1234F");
    await userEvent.click(screen.getByRole("button", { name: "Save payout account" }));
    await waitFor(() => expect(screen.getByLabelText("PAN")).toHaveValue(""));
    expect(handler).toHaveBeenCalledTimes(1);
    const puts = seen.filter((s) => s.method === "PUT" && s.path === "/v1/wallet/payout-account");
    expect(puts).toHaveLength(2);
    expect(puts[1].body).toBe(puts[0].body);
  });
});
