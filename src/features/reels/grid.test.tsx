import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a) } };
});

vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn" }) }));

import { hideCreator, resetAvailability } from "./availability";
import { ProfileReels, ReelSearchResults, SavedReels } from "./grid";

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
beforeEach(() => {
  get.mockReset();
  resetAvailability();
});

describe("reel grids", () => {
  it("lists a creator's reels as links to the reel page and pages with the API cursor", async () => {
    get.mockImplementation(async (_p: string, o: { params: { query: { cursor?: string } } }) =>
      o.params.query.cursor ? { data: { items: [reel("c")], nextCursor: null }, response: { status: 200 } } : { data: { items: [reel("a"), reel("b")], nextCursor: "cur-1" }, response: { status: 200 } },
    );
    wrap(<ProfileReels handle="Maya" />);
    const links = await screen.findAllByRole("link", { name: /Watch reel/ });
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/reels/a", "/reels/b"]);
    expect(get.mock.calls[0][1].params.path).toEqual({ handle: "Maya" });
    await userEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(screen.getAllByRole("link", { name: /Watch reel/ })).toHaveLength(3));
    expect(get.mock.calls[1][1].params.query).toMatchObject({ cursor: "cur-1" });
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("drops a blocked creator's tiles at once and anything not published", async () => {
    get.mockResolvedValue({ data: { items: [reel("a"), reel("b"), reel("h", { status: "HIDDEN" })], nextCursor: null }, response: { status: 200 } });
    wrap(<SavedReels />);
    await screen.findAllByRole("link", { name: /Watch reel/ });
    expect(screen.getAllByRole("link", { name: /Watch reel/ })).toHaveLength(2);
    act(() => hideCreator({ id: "u-a", handle: "maker_a" }));
    expect(screen.getAllByRole("link", { name: /Watch reel/ })).toHaveLength(1);
  });

  it("says so when there is nothing, and asks for words before searching", async () => {
    get.mockResolvedValue({ data: { items: [], nextCursor: null }, response: { status: 200 } });
    wrap(<ReelSearchResults q="  " />);
    expect(screen.getByText("Search reels")).toBeInTheDocument();
    expect(get).not.toHaveBeenCalled();
    wrap(<ReelSearchResults q="woodwork" />);
    expect(await screen.findByText("No reels match")).toBeInTheDocument();
    expect(get.mock.calls[0][1].params.query).toMatchObject({ q: "woodwork" });
  });

  it("shows an error with a retry", async () => {
    get.mockResolvedValue({ error: { error: { code: "INTERNAL", message: "m", details: null }, requestId: "r1" }, response: { status: 500 } });
    wrap(<SavedReels />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
