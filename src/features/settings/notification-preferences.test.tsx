import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const put = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), PUT: (...a: unknown[]) => put(...a) } };
});

import { NotificationPreferences, labelFor } from "./notification-preferences";
import type { PreferenceType } from "./queries";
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

  it("says Saved after a toggle is stored, and the error (not Saved) when it is not", async () => {
    put.mockResolvedValueOnce(list([items[0], { ...items[1], email: true }, items[2]])).mockResolvedValueOnce(apiError(500));
    renderWithClient(<NotificationPreferences />);
    await userEvent.click(await screen.findByRole("switch", { name: /course approved.*email/i }));
    expect(await screen.findByRole("status")).toHaveTextContent("Saved");
    await userEvent.click(screen.getByRole("switch", { name: /order receipt.*in-app/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  });

  it("shows messages as New message, and a key it has never heard of as plain words with working switches", async () => {
    const odd = { type: "gig.paused_by_plan", inApp: true, email: false } as unknown as (typeof items)[number];
    get.mockResolvedValue(list([{ type: "message.new", inApp: true, email: true }, odd]));
    put.mockResolvedValue(list([{ type: "message.new", inApp: true, email: true }, { ...odd, email: true }]));
    renderWithClient(<NotificationPreferences />);
    expect(await screen.findByRole("switch", { name: /^New message in-app/i })).toBeInTheDocument();
    expect(labelFor("gig.paused_by_plan" as PreferenceType)).toBe("Gig paused by plan");
    const email = screen.getByRole("switch", { name: /Gig paused by plan email/i });
    await userEvent.click(email);
    await waitFor(() => expect(put).toHaveBeenCalledWith("/v1/me/notification-preferences", { body: { items: [{ type: "gig.paused_by_plan", email: true }] } }));
  });
});
