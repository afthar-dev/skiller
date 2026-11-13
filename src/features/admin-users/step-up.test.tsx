import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions: ["user.view", "user.suspend"] } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/admin/users/u1", useSearchParams: () => new URLSearchParams() }));

import { setAccessToken, setStepUpHandler } from "@/lib/api";
import { UserDetail } from "./user-detail";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const detail = (status: string) => ({
  user: { id: "u1", email: "ada@example.com", status, emailVerifiedAt: null, createdAt: "2026-01-01T00:00:00.000Z" },
  profile: null,
  roles: [],
  activeSessions: 0,
  recentAudit: [],
});

let suspendCalls: { body: string }[];
let status: string;

beforeEach(() => {
  suspendCalls = [];
  status = "ACTIVE";
  setAccessToken("token");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const req = input instanceof Request ? input : new Request(input, init);
      if (req.method === "GET") return json(200, detail(status));
      suspendCalls.push({ body: await req.clone().text() });
      // The first try needs the email code; the retry after step-up goes through.
      if (suspendCalls.length === 1) return json(403, { error: { code: "STEP_UP_REQUIRED", message: "m", details: null }, requestId: "r" });
      status = "SUSPENDED";
      return json(200, { id: "u1", status: "SUSPENDED", changed: true });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  setStepUpHandler(async () => false);
});

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <UserDetail userId="u1" />
    </QueryClientProvider>,
  );
}

describe("step-up on suspend", () => {
  it("asks for the code only when the API demands it, then sends the same request again and finishes", async () => {
    const stepUp = vi.fn(async () => true);
    setStepUpHandler(stepUp);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Suspend" }));
    await userEvent.type(screen.getByLabelText("Reason"), "abuse");
    expect(stepUp).not.toHaveBeenCalled(); // never asked up front
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Suspend" }));
    await waitFor(() => expect(suspendCalls).toHaveLength(2));
    expect(stepUp).toHaveBeenCalledTimes(1);
    expect(suspendCalls[1].body).toBe(suspendCalls[0].body);
    expect(JSON.parse(suspendCalls[1].body)).toEqual({ reason: "abuse" });
    expect(await screen.findByRole("button", { name: "Unsuspend" })).toBeInTheDocument();
  });

  it("keeps the dialog open and the member active when the code is refused", async () => {
    setStepUpHandler(async () => false);
    open();
    await userEvent.click(await screen.findByRole("button", { name: "Suspend" }));
    await userEvent.type(screen.getByLabelText("Reason"), "abuse");
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Suspend" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(suspendCalls).toHaveLength(1);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
