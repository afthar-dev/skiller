import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const put = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), PUT: (...a: unknown[]) => put(...a) } };
});

import { NotificationPreferences } from "./notification-preferences";
import { apiError, renderWithClient } from "./test-utils";

const items = [
  { type: "order.receipt", inApp: true, email: true },
  { type: "course.approved", inApp: true, email: false },
  { type: "marketing_opt_in", inApp: true, email: false },
];
const list = (rows = items) => ({ data: { items: rows }, response: { status: 200 } });

beforeEach(() => {
  get.mockReset();
  put.mockReset();
  get.mockResolvedValue(list());
});

describe("NotificationPreferences", () => {
  it("saves a toggle through PUT with only the changed channel", async () => {
    put.mockResolvedValue(list([items[0], { ...items[1], email: true }, items[2]]));
    renderWithClient(<NotificationPreferences />);
    const email = await screen.findByRole("switch", { name: /course approved.*email/i });
    expect(email).toHaveAttribute("aria-checked", "false");
    await userEvent.click(email);
    await waitFor(() => expect(put).toHaveBeenCalledWith("/v1/me/notification-preferences", { body: { items: [{ type: "course.approved", email: true }] } }));
    await waitFor(() => expect(screen.getByRole("switch", { name: /course approved.*email/i })).toHaveAttribute("aria-checked", "true"));
  });

  it("flips at once and reverts with a message when saving fails", async () => {
    put.mockResolvedValue(apiError(500));
    renderWithClient(<NotificationPreferences />);
    const inApp = await screen.findByRole("switch", { name: /order receipt.*in-app/i });
    expect(inApp).toHaveAttribute("aria-checked", "true");
    await userEvent.click(inApp);
    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.getByRole("switch", { name: /order receipt.*in-app/i })).toHaveAttribute("aria-checked", "true");
  });

  it("shows promo email as one more preference using marketing_opt_in, with a single email switch", async () => {
    put.mockResolvedValue(list([items[0], items[1], { ...items[2], email: true }]));
    renderWithClient(<NotificationPreferences />);
    const promo = await screen.findByRole("switch", { name: /promotional email/i });
    expect(screen.queryByRole("switch", { name: /promotional email.*in-app/i })).not.toBeInTheDocument();
    await userEvent.click(promo);
    await waitFor(() => expect(put).toHaveBeenCalledWith("/v1/me/notification-preferences", { body: { items: [{ type: "marketing_opt_in", email: true }] } }));
  });

  it("shows an error state when loading fails", async () => {
    get.mockResolvedValueOnce(apiError(500)).mockResolvedValue(list());
    renderWithClient(<NotificationPreferences />);
    await userEvent.click(await screen.findByRole("button", { name: /retry/i }));
    expect(await screen.findByRole("switch", { name: /order receipt.*email/i })).toBeInTheDocument();
  });
});
