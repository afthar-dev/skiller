import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const signOut = vi.fn();
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: {}, signOut }), onSessionEnded: () => () => undefined }));

const get = vi.fn();
const post = vi.fn();
const del = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a), DELETE: (...a: unknown[]) => del(...a) } };
});

import { SessionsList } from "./sessions-list";
import { apiError, renderWithClient } from "./test-utils";

const session = (id: string, current: boolean, userAgent: string) => ({
  id,
  userAgent,
  ip: "203.0.113.7",
  createdAt: "2026-11-01T10:00:00.000Z",
  lastUsedAt: "2026-11-06T10:00:00.000Z",
  expiresAt: "2026-12-01T10:00:00.000Z",
  current,
});
const two = { data: { items: [session("s1", true, "Chrome on Windows"), session("s2", false, "Safari on iPhone")] }, response: { status: 200 } };
const noContent = { data: undefined, response: { status: 204 } };

beforeEach(() => {
  signOut.mockReset();
  get.mockReset();
  post.mockReset();
  del.mockReset();
});

describe("SessionsList", () => {
  it("marks the current session", async () => {
    get.mockResolvedValue(two);
    renderWithClient(<SessionsList />);
    const current = (await screen.findByText("Chrome on Windows")).closest("li")!;
    expect(current).toHaveTextContent(/this device/i);
    expect(screen.getByText("Safari on iPhone").closest("li")).not.toHaveTextContent(/this device/i);
  });

  it("revoking another session calls the API and refreshes the list", async () => {
    get.mockResolvedValueOnce(two).mockResolvedValue({ data: { items: [two.data.items[0]] }, response: { status: 200 } });
    del.mockResolvedValue(noContent);
    renderWithClient(<SessionsList />);
    await userEvent.click(await screen.findByRole("button", { name: /revoke.*safari/i }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/v1/auth/sessions/{id}", { params: { path: { id: "s2" } } }));
    await waitFor(() => expect(screen.queryByText("Safari on iPhone")).not.toBeInTheDocument());
    expect(signOut).not.toHaveBeenCalled();
  });

  it("revoking the current session signs out", async () => {
    get.mockResolvedValue(two);
    del.mockResolvedValue(noContent);
    renderWithClient(<SessionsList />);
    await userEvent.click(await screen.findByRole("button", { name: /sign out of this device/i }));
    await waitFor(() => expect(del).toHaveBeenCalledWith("/v1/auth/sessions/{id}", { params: { path: { id: "s1" } } }));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  });

  it("Sign out other devices calls revoke-others and refreshes", async () => {
    get.mockResolvedValueOnce(two).mockResolvedValue({ data: { items: [two.data.items[0]] }, response: { status: 200 } });
    post.mockResolvedValue(noContent);
    renderWithClient(<SessionsList />);
    await userEvent.click(await screen.findByRole("button", { name: /sign out other devices/i }));
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/auth/sessions/revoke-others"));
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("button", { name: /sign out other devices/i })).not.toBeInTheDocument());
  });

  it("shows a message when revoking fails and keeps the row", async () => {
    get.mockResolvedValue(two);
    del.mockResolvedValue(apiError(500));
    renderWithClient(<SessionsList />);
    await userEvent.click(await screen.findByRole("button", { name: /revoke.*safari/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.getByText("Safari on iPhone")).toBeInTheDocument();
  });

  it("a 403 shows no-access and never signs out", async () => {
    get.mockResolvedValue(apiError(403, "FORBIDDEN"));
    renderWithClient(<SessionsList />);
    expect(await screen.findByText(/don't have access/i)).toBeInTheDocument();
    expect(signOut).not.toHaveBeenCalled();
  });

  it("shows an error state with retry on failure", async () => {
    get.mockResolvedValueOnce(apiError(500)).mockResolvedValue(two);
    renderWithClient(<SessionsList />);
    await userEvent.click(await screen.findByRole("button", { name: /retry/i }));
    expect(await screen.findByText("Chrome on Windows")).toBeInTheDocument();
  });
});
