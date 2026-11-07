import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const del = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), DELETE: (...a: unknown[]) => del(...a) } };
});

import { BlockedList } from "./blocked-list";
import { MutedList } from "./muted-list";
import { apiError, renderWithClient } from "./test-utils";

const row = (id: string, handle: string, displayName: string) => ({ id, handle, displayName, since: "2026-11-01T10:00:00.000Z" });
const page = (items: ReturnType<typeof row>[], nextCursor: string | null = null) => ({ data: { items, nextCursor }, response: { status: 200 } });

beforeEach(() => {
  get.mockReset();
  del.mockReset();
});

describe("BlockedList", () => {
  it("unblock removes the row", async () => {
    get.mockResolvedValue(page([row("1", "bob", "Bob"), row("2", "cat", "Cat")]));
    del.mockResolvedValue({ data: { blocked: false }, response: { status: 200 } });
    renderWithClient(<BlockedList />);
    await userEvent.click(await screen.findByRole("button", { name: /unblock bob/i }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/v1/blocks/{handle}", { params: { path: { handle: "bob" } } }));
    await waitFor(() => expect(screen.queryByText("Bob")).not.toBeInTheDocument());
    expect(screen.getByText("Cat")).toBeInTheDocument();
  });

  it("puts the row back with a message when unblocking fails", async () => {
    get.mockResolvedValue(page([row("1", "bob", "Bob")]));
    del.mockResolvedValue(apiError(500));
    renderWithClient(<BlockedList />);
    await userEvent.click(await screen.findByRole("button", { name: /unblock bob/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(await screen.findByText("Bob")).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    get.mockResolvedValue(page([]));
    renderWithClient(<BlockedList />);
    expect(await screen.findByText(/no blocked members/i)).toBeInTheDocument();
  });

  it("loads the next page with the cursor", async () => {
    get.mockResolvedValueOnce(page([row("1", "bob", "Bob")], "c1")).mockResolvedValueOnce(page([row("2", "cat", "Cat")]));
    renderWithClient(<BlockedList />);
    await userEvent.click(await screen.findByRole("button", { name: /load more/i }));
    expect(await screen.findByText("Cat")).toBeInTheDocument();
    expect(get).toHaveBeenLastCalledWith("/v1/me/blocks", { params: { query: { cursor: "c1" } } });
  });
});

describe("MutedList", () => {
  it("unmute removes the row", async () => {
    get.mockResolvedValue(page([row("1", "dan", "Dan")]));
    del.mockResolvedValue({ data: { muted: false }, response: { status: 200 } });
    renderWithClient(<MutedList />);
    await userEvent.click(await screen.findByRole("button", { name: /unmute dan/i }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/v1/mutes/{handle}", { params: { path: { handle: "dan" } } }));
    await waitFor(() => expect(screen.queryByText("Dan")).not.toBeInTheDocument());
    expect(await screen.findByText(/no muted creators/i)).toBeInTheDocument();
  });

  it("shows the empty state", async () => {
    get.mockResolvedValue(page([]));
    renderWithClient(<MutedList />);
    expect(await screen.findByText(/no muted creators/i)).toBeInTheDocument();
  });
});
