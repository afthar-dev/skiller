import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  let n = 0;
  return { ...actual, newIdempotencyKey: () => `key-${++n}`, api: { POST: (...a: unknown[]) => post(...a) } };
});

import { RefundDialog } from "./refund-dialog";
import { isRefundWindowOpen } from "./refund-window";

const order = { id: "o1", totalPaise: "49950", items: [{ title: "Intro to Design" }] };
const refusal = (status: number, code: string, message: string) => ({ error: { error: { code, message, details: null }, requestId: "r" }, response: { status } });
const keyOf = (n: number) => (post.mock.calls[n][1] as { headers: Record<string, string> }).headers["Idempotency-Key"];

function renderDialog(onOpenChange = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  render(
    <QueryClientProvider client={client}>
      <RefundDialog order={order} open onOpenChange={onOpenChange} />
    </QueryClientProvider>,
  );
  return { onOpenChange, invalidate };
}

beforeEach(() => post.mockReset());

describe("isRefundWindowOpen", () => {
  const now = new Date("2026-11-08T12:00:00.000Z");
  it("is open for a paid order within 7 days of payment", () => {
    expect(isRefundWindowOpen({ status: "PAID", paidAt: "2026-11-02T12:00:01.000Z" }, now)).toBe(true);
  });
  it("is closed after 7 days, unpaid, or already refunded", () => {
    expect(isRefundWindowOpen({ status: "PAID", paidAt: "2026-11-01T11:59:59.000Z" }, now)).toBe(false);
    expect(isRefundWindowOpen({ status: "CREATED", paidAt: null }, now)).toBe(false);
    expect(isRefundWindowOpen({ status: "REFUNDED", paidAt: "2026-11-07T12:00:00.000Z" }, now)).toBe(false);
    expect(isRefundWindowOpen({ status: "PAID", paidAt: null }, now)).toBe(false);
  });
});

describe("RefundDialog", () => {
  it("sends the reason with an Idempotency-Key and refreshes the orders, so the refund state comes from the server", async () => {
    post.mockResolvedValue({ data: { id: "r1", status: "REQUESTED" }, response: { status: 201 } });
    const { onOpenChange, invalidate } = renderDialog();
    await userEvent.type(screen.getByLabelText(/why/i), "Not what I expected");
    await userEvent.click(screen.getByRole("button", { name: "Request refund" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["orders"] });
    expect(post).toHaveBeenCalledWith("/v1/orders/{id}/refund-requests", {
      params: { path: { id: "o1" } },
      body: { reason: "Not what I expected" },
      headers: { "Idempotency-Key": "key-1" },
    });
  });

  it("needs a reason", async () => {
    renderDialog();
    await userEvent.click(screen.getByRole("button", { name: "Request refund" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/reason/i);
    expect(post).not.toHaveBeenCalled();
  });

  it("shows the API's refusal text", async () => {
    post.mockResolvedValue(refusal(422, "REFUND_NOT_ELIGIBLE", "Refunds are possible only while less than 30% of the course is completed"));
    renderDialog();
    await userEvent.type(screen.getByLabelText(/why/i), "Changed my mind");
    await userEvent.click(screen.getByRole("button", { name: "Request refund" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Refunds are possible only while less than 30% of the course is completed");
  });

  it("keeps the key when retried after a network error, and takes a new one after a refusal", async () => {
    post
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce(refusal(422, "REFUND_NOT_ELIGIBLE", "Too late"))
      .mockResolvedValue({ data: { id: "r1" }, response: { status: 201 } });
    renderDialog();
    await userEvent.type(screen.getByLabelText(/why/i), "Reason");
    const submit = screen.getByRole("button", { name: "Request refund" });
    await userEvent.click(submit);
    await screen.findByRole("alert");
    await userEvent.click(submit);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(2));
    await screen.findByText("Too late");
    await userEvent.click(submit);
    await waitFor(() => expect(post).toHaveBeenCalledTimes(3));
    expect(keyOf(0)).toBe(keyOf(1));
    expect(keyOf(2)).not.toBe(keyOf(1));
  });
});
