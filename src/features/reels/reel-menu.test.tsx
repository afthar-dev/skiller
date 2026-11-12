import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";

const put = vi.fn();
const get = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { PUT: (...a: unknown[]) => put(...a), GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) } };
});
const toast = { error: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toast.error(...a), success: (...a: unknown[]) => toast.success(...a) } }));
const session: { status: "signedIn" | "signedOut"; me: { profile: { userId: string } } | null } = { status: "signedIn", me: { profile: { userId: "viewer" } } };
vi.mock("@/features/auth", () => ({ useSession: () => session }));
vi.mock("./player", () => ({ Player: ({ reel: r }: { reel: { id: string } }) => <div data-testid={`player-${r.id}`} /> }));

import { resetAvailability } from "./availability";
import { ReelFeed } from "./feed";
import { ReelMenu } from "./reel-menu";

const ok = (data: unknown) => ({ data, response: { status: 200 } });
const failed = { error: { error: { code: "INTERNAL", message: "m", details: null }, requestId: "r" }, response: { status: 500 } };
const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);

beforeEach(() => {
  [put, get, post, toast.error, toast.success].forEach((m) => m.mockReset());
  session.status = "signedIn";
  session.me = { profile: { userId: "viewer" } };
  resetAvailability();
  vi.stubGlobal("IntersectionObserver", undefined);
});

describe("ReelMenu", () => {
  it("has no menu on your own reel", () => {
    session.me = { profile: { userId: "u-r1" } };
    wrap(<ReelMenu reel={reel("r1")} />);
    expect(screen.queryByRole("button", { name: "More about this reel" })).not.toBeInTheDocument();
  });

  it("opens the report dialog for the reel", async () => {
    wrap(<ReelMenu reel={reel("r1")} />);
    await userEvent.click(screen.getByRole("button", { name: "More about this reel" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Report reel/ }));
    expect(await screen.findByRole("heading", { name: "Report this reel" })).toBeInTheDocument();
  });

  it("asks a visitor to sign in", async () => {
    session.status = "signedOut";
    session.me = null;
    wrap(<ReelMenu reel={reel("r1")} />);
    await userEvent.click(screen.getByRole("button", { name: "More about this reel" }));
    expect(await screen.findByRole("menuitem", { name: "Sign in to report or block" })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Block/ })).not.toBeInTheDocument();
  });

  it("brings the creator back and says so when a mute fails", async () => {
    put.mockResolvedValue(failed);
    get.mockResolvedValue(ok({ items: [reel("a"), reel("b")], nextCursor: null, refreshed: false }));
    wrap(<ReelFeed kind="forYou" />);
    await screen.findByTestId("player-a");
    await userEvent.click(screen.getAllByRole("button", { name: "More about this reel" })[0]);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Mute @maker_a" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.getByTestId("player-a")).toBeInTheDocument();
  });
});

describe("blocking from a reel", () => {
  it("asks first, then every reel of that creator vanishes from the feed while the request is still running", async () => {
    let answer!: (v: unknown) => void;
    put.mockReturnValue(new Promise((r) => (answer = r)));
    get.mockResolvedValue(ok({ items: [reel("a"), reel("b", { creator: { id: "u-a", handle: "maker_a", displayName: "Maker A", avatar: null } }), reel("c")], nextCursor: null, refreshed: false }));
    wrap(<ReelFeed kind="forYou" />);
    await screen.findByTestId("player-a");
    expect(screen.getByTestId("player-b")).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("button", { name: "More about this reel" })[0]);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Block @maker_a" }));
    expect(await screen.findByRole("heading", { name: "Block @maker_a?" })).toBeInTheDocument();
    expect(put).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Block" }));

    await waitFor(() => expect(screen.queryByTestId("player-a")).not.toBeInTheDocument());
    expect(screen.queryByTestId("player-b")).not.toBeInTheDocument();
    expect(screen.getByTestId("player-c")).toBeInTheDocument();
    expect(put).toHaveBeenCalledWith("/v1/blocks/{handle}", { params: { path: { handle: "maker_a" } } });

    await act(async () => answer(ok({ blocked: true })));
    expect(toast.success).toHaveBeenCalledWith("Blocked @maker_a");
    expect(screen.queryByTestId("player-a")).not.toBeInTheDocument();
  });

  it("puts the reels back when the block fails", async () => {
    put.mockResolvedValue(failed);
    get.mockResolvedValue(ok({ items: [reel("a"), reel("c")], nextCursor: null, refreshed: false }));
    wrap(<ReelFeed kind="forYou" />);
    await screen.findByTestId("player-a");
    await userEvent.click(screen.getAllByRole("button", { name: "More about this reel" })[0]);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Block @maker_a" }));
    await userEvent.click(await screen.findByRole("button", { name: "Block" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(await screen.findByTestId("player-a")).toBeInTheDocument();
  });
});
