import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions: ["payout.approve", "wallet.view_any"] } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/admin/payouts/po1", useSearchParams: () => new URLSearchParams() }));

import { setAccessToken, setStepUpHandler } from "@/lib/api";
import { PayoutDetail } from "./payouts";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const payout = (status: string) => ({
  id: "po1", ownerType: "USER", ownerId: "u9", status, mode: "IMPS", amountPaise: "500000", tdsPaise: "5000", tdsBps: 100, netPaise: "495000", currency: "INR", utr: null, failureReason: null,
  requestedBy: "u9", approvedBy: null, createdAt: "2026-01-02T00:00:00.000Z", approvedAt: null, paidAt: null, destination: null,
});

let approveCalls: string[];
let status: string;

beforeEach(() => {
  approveCalls = [];
  status = "REQUESTED";
  setAccessToken("token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      if (req.method === "GET") return json(200, payout(status));
      approveCalls.push(new URL(req.url).pathname);
      if (approveCalls.length === 1) return json(403, { error: { code: "STEP_UP_REQUIRED", message: "m", details: null }, requestId: "r" });
      status = "APPROVED";
      return json(200, payout("APPROVED"));
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  setStepUpHandler(async () => false);
});

describe("step-up on payout approval", () => {
  it("asks for the code only when the API demands it, then repeats the same request once and shows the new state", async () => {
    const stepUp = vi.fn(async () => true);
    setStepUpHandler(stepUp);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayoutDetail payoutId="po1" />
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Approve payout po1" }));
    expect(stepUp).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve payout" }));
    await waitFor(() => expect(approveCalls).toHaveLength(2));
    expect(stepUp).toHaveBeenCalledTimes(1);
    expect(approveCalls[1]).toBe(approveCalls[0]);
    expect(approveCalls[0]).toBe("/v1/admin/payouts/po1/approve");
    await waitFor(() => expect(screen.queryByRole("button", { name: "Approve payout po1" })).not.toBeInTheDocument());
    expect(screen.getAllByText("Approved").length).toBeGreaterThan(0);
  });

  it("a refused code leaves the payout alone and the dialog open", async () => {
    setStepUpHandler(async () => false);
    const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={client}>
        <PayoutDetail payoutId="po1" />
      </QueryClientProvider>,
    );
    await userEvent.click(await screen.findByRole("button", { name: "Approve payout po1" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve payout" }));
    await waitFor(() => expect(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve payout" })).toBeEnabled());
    expect(approveCalls).toHaveLength(1);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
