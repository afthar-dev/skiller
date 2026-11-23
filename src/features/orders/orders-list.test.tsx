import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: vi.fn() } };
});

import { OrdersList } from "./orders-list";

const now = Date.now();
const iso = (daysAgo: number) => new Date(now - daysAgo * 86_400_000).toISOString();
const order = (over: Record<string, unknown>) => ({
  id: "o1",
  status: "PAID",
  currency: "INR",
  listPricePaise: "49950",
  discountPaise: "0",
  totalPaise: "49950",
  couponCode: null,
  razorpayOrderId: "order_R1",
  items: [{ itemType: "COURSE", itemId: "c1", title: "Intro to Design", unitPricePaise: "49950" }],
  createdAt: iso(1),
  paidAt: iso(1),
  invoiceId: "inv1",
  creditNoteId: null,
  refund: null,
  ...over,
});
const page = (items: unknown[], nextCursor: string | null = null) => ({ data: { items, nextCursor }, response: { status: 200 } });

function renderList() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <OrdersList />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
  get.mockReset();
  vi.restoreAllMocks();
});

describe("OrdersList", () => {
  it("shows status, amount and coupon for each order", async () => {
    get.mockResolvedValue(page([order({ totalPaise: "44955", discountPaise: "4995", couponCode: "SAVE10" }), order({ id: "o2", status: "REFUNDED", paidAt: iso(20), creditNoteId: "cn1" })]));
    renderList();
    const rows = await screen.findAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Intro to Design");
    expect(rows[0]).toHaveTextContent("₹449.55");
    expect(rows[0]).toHaveTextContent("Paid");
    expect(rows[0]).toHaveTextContent("SAVE10");
    expect(rows[1]).toHaveTextContent("Refunded");
  });

  it("says so when there are no orders", async () => {
    get.mockResolvedValue(page([]));
    renderList();
    expect(await screen.findByText(/no orders yet/i)).toBeInTheDocument();
  });

  it("fetches the invoice link when asked, opens it, and does not keep it", async () => {
    get.mockImplementation(async (path: string) =>
      path === "/v1/orders" ? page([order({})]) : { data: { url: "https://files.example/invoice.pdf?sig=abc", expiresInSec: 300, expiresAt: iso(0) }, response: { status: 200 } },
    );
    // As a browser answers: the tab opens, and `noopener` would make the return value null, so the page must not ask for it that way.
    const open = vi.spyOn(window, "open").mockImplementation((_u, _t, features) => (/noopener/.test(features ?? "") ? null : ({} as Window)));
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    renderList();
    expect(get).not.toHaveBeenCalledWith("/v1/invoices/{id}/download", expect.anything());
    await userEvent.click(await screen.findByRole("button", { name: /download invoice/i }));
    await waitFor(() => expect(open).toHaveBeenCalledWith("https://files.example/invoice.pdf?sig=abc", "_blank"));
    expect(assign).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledWith("/v1/invoices/{id}/download", { params: { path: { id: "inv1" } } });
    expect(document.body.innerHTML).not.toContain("sig=abc");
    // A second tap asks again for a fresh link.
    await userEvent.click(screen.getByRole("button", { name: /download invoice/i }));
    await waitFor(() => expect(get.mock.calls.filter((c) => c[0] === "/v1/invoices/{id}/download")).toHaveLength(2));
  });

  it("tells the learner when the invoice is still being prepared", async () => {
    get.mockImplementation(async (path: string) =>
      path === "/v1/orders"
        ? page([order({})])
        : { error: { error: { code: "INVOICE_NOT_READY", message: "The invoice is still being prepared; try again shortly", details: null } }, response: { status: 409 } },
    );
    renderList();
    await userEvent.click(await screen.findByRole("button", { name: /download invoice/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/still being prepared/i);
  });

  it("offers the credit note for a refunded order", async () => {
    get.mockResolvedValue(page([order({ status: "REFUNDED", creditNoteId: "cn1" })]));
    renderList();
    expect(await screen.findByRole("button", { name: /download credit note/i })).toBeInTheDocument();
  });

  it("offers a refund only for a paid order inside the 7 day window", async () => {
    get.mockResolvedValue(
      page([order({ id: "recent" }), order({ id: "old", paidAt: iso(9), items: [{ itemType: "COURSE", itemId: "c2", title: "Older course", unitPricePaise: "100" }] }), order({ id: "gone", status: "REFUNDED" })]),
    );
    renderList();
    const rows = await screen.findAllByRole("listitem");
    expect(within(rows[0]).getByRole("button", { name: "Request refund" })).toBeInTheDocument();
    expect(within(rows[1]).queryByRole("button", { name: "Request refund" })).not.toBeInTheDocument();
    expect(within(rows[2]).queryByRole("button", { name: "Request refund" })).not.toBeInTheDocument();
  });

  it("loads the next page", async () => {
    get.mockResolvedValueOnce(page([order({})], "cur1")).mockResolvedValueOnce(page([order({ id: "o9", items: [{ itemType: "COURSE", itemId: "c9", title: "Second course", unitPricePaise: "1" }] })]));
    renderList();
    await userEvent.click(await screen.findByRole("button", { name: /load more/i }));
    expect(await screen.findByText("Second course")).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith("/v1/orders", { params: { query: { limit: 20, cursor: "cur1" } } });
  });
});

describe("OrdersList refund state", () => {
  it.each([
    ["REQUESTED", "Refund requested"],
    ["APPROVED", "Refund approved"],
    ["PROCESSING", "Refund being processed"],
    ["PROCESSED", "Refund processed"],
  ])("shows %s from the order after a reload and hides Request refund", async (status, text) => {
    get.mockResolvedValue(page([order({ refund: { id: "r1", status, requestedAt: iso(0) } })]));
    renderList();
    const row = (await screen.findAllByRole("listitem"))[0];
    expect(within(row).getByText(text)).toBeInTheDocument();
    expect(within(row).queryByRole("button", { name: "Request refund" })).not.toBeInTheDocument();
  });

  it("shows the refund state once the refreshed orders carry it", async () => {
    const post = vi.fn().mockResolvedValue({ data: { id: "r1", status: "REQUESTED" }, response: { status: 201 } });
    const { api } = await import("@/lib/api");
    vi.spyOn(api, "POST").mockImplementation(post);
    get.mockResolvedValueOnce(page([order({})])).mockResolvedValue(page([order({ refund: { id: "r1", status: "REQUESTED", requestedAt: iso(0) } })]));
    renderList();
    await userEvent.click(await screen.findByRole("button", { name: "Request refund" }));
    await userEvent.type(await screen.findByLabelText(/why/i), "Changed my mind");
    const dialog = screen.getByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Request refund" }));
    expect(await screen.findByText("Refund requested")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Request refund" })).not.toBeInTheDocument();
  });
});
