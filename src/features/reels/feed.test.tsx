import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";

const get = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a) } };
});
const playClicks = vi.fn();
vi.mock("./player", () => ({
  Player: ({ reel: r, preload }: { reel: { id: string }; preload?: boolean }) => (
    <div data-testid={`player-${r.id}`} data-preload={String(!!preload)}>
      <button type="button" data-reel-action="play" onClick={() => playClicks(r.id)}>
        play {r.id}
      </button>
    </div>
  ),
}));
vi.mock("./slide-extras", () => ({ SlideExtras: () => null }));
const session = { status: "signedIn" as "signedIn" | "signedOut" | "loading" };
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: session.status, me: null }) }));

import { markReelUnavailable, resetAvailability } from "./availability";
import { ReelFeed } from "./feed";
import { getReelMuted, setReelMuted } from "./use-reel-playback";

type Observer = { cb: IntersectionObserverCallback; targets: Set<Element> };
const observers: Observer[] = [];
class FakeObserver {
  private rec: Observer;
  constructor(cb: IntersectionObserverCallback) {
    this.rec = { cb, targets: new Set() };
    observers.push(this.rec);
  }
  observe(el: Element) {
    this.rec.targets.add(el);
  }
  unobserve() {}
  disconnect() {
    this.rec.targets.clear();
  }
  takeRecords() {
    return [];
  }
}

/** Reports slide `index` as the one on screen. */
function show(index: number) {
  act(() => {
    for (const o of observers) {
      for (const el of o.targets) {
        if ((el as HTMLElement).dataset.reelIndex === String(index)) {
          o.cb([{ target: el, isIntersecting: true, intersectionRatio: 1 } as unknown as IntersectionObserverEntry], {} as IntersectionObserver);
        }
      }
    }
  });
}

const scrolled: string[] = [];
beforeEach(() => {
  get.mockReset();
  playClicks.mockReset();
  observers.length = 0;
  scrolled.length = 0;
  session.status = "signedIn";
  resetAvailability();
  setReelMuted(true);
  vi.stubGlobal("IntersectionObserver", FakeObserver);
  Element.prototype.scrollIntoView = function (this: Element) {
    scrolled.push((this as HTMLElement).dataset.reelId ?? "");
  };
});
afterEach(() => vi.unstubAllGlobals());

const page = (ids: string[], nextCursor: string | null = null, over: Record<string, unknown> = {}) => ({
  data: { items: ids.map((id) => reel(id, over)), nextCursor, refreshed: false },
  response: { status: 200 },
});

function renderFeed(ui: ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

const slides = () => document.querySelectorAll("[data-reel-index]");

describe("ReelFeed paging", () => {
  it("passes the API cursor back unchanged and shows no reel twice when pages overlap", async () => {
    get.mockImplementation(async (_path: string, opts: { params: { query: { cursor?: string } } }) => (opts.params.query.cursor ? page(["b", "c"], null) : page(["a", "b"], "signed-cursor-1")));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(3));
    expect(Array.from(slides()).map((s) => (s as HTMLElement).dataset.reelId)).toEqual(["a", "b", "c"]);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get.mock.calls[1][1].params.query).toMatchObject({ cursor: "signed-cursor-1" });
    expect(get.mock.calls[0][0]).toBe("/v1/feed/for-you");
  });

  it("starts with the given reel and does not repeat it when the feed returns it too", async () => {
    get.mockImplementation(async (path: string) => (path === "/v1/reels/{id}" ? { data: reel("a", { likedByMe: true }), response: { status: 200 } } : page(["x", "a", "b"])));
    renderFeed(<ReelFeed kind="forYou" first={reel("a")} />);
    await waitFor(() => expect(slides()).toHaveLength(3));
    expect(Array.from(slides()).map((s) => (s as HTMLElement).dataset.reelId)).toEqual(["a", "x", "b"]);
    // The signed-in viewer's own copy is fetched, so their like shows.
    expect(get).toHaveBeenCalledWith("/v1/reels/{id}", { params: { path: { id: "a" } } });
  });

  it("asks for more only when the viewer nears the end", async () => {
    const ids = (from: number) => Array.from({ length: 6 }, (_, i) => `r${from + i}`);
    get.mockImplementation(async (_p: string, opts: { params: { query: { cursor?: string } } }) => (opts.params.query.cursor ? page(ids(6), null) : page(ids(0), "next")));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(6));
    expect(get).toHaveBeenCalledTimes(1);
    show(2);
    expect(get).toHaveBeenCalledTimes(1);
    show(3);
    await waitFor(() => expect(get).toHaveBeenCalledTimes(2));
  });
});

describe("ReelFeed structure", () => {
  it("is a feed of articles with a position, and a set size of -1 while more pages exist", async () => {
    get.mockImplementation(async (_p: string, opts: { params: { query: { cursor?: string } } }) => (opts.params.query.cursor ? page(["c"], null) : page(["a", "b"], "next")));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(3));
    const items = Array.from(slides());
    items.forEach((el) => expect(el.tagName).toBe("ARTICLE"));
    expect(items.map((el) => el.getAttribute("aria-posinset"))).toEqual(["1", "2", "3"]);
    // Everything is loaded now: the size is known.
    expect(items.map((el) => el.getAttribute("aria-setsize"))).toEqual(["3", "3", "3"]);
  });

  it("does not claim a size while more reels can still load", async () => {
    get.mockResolvedValue(page(["a", "b"], "more"));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(2));
    expect(Array.from(slides()).map((el) => el.getAttribute("aria-setsize"))).toEqual(["-1", "-1"]);
  });
});

describe("ReelFeed players", () => {
  it("loads the next reel ahead of time and no other", async () => {
    get.mockResolvedValue(page(["a", "b", "c", "d"]));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(4));
    expect(screen.getByTestId("player-a")).toHaveAttribute("data-preload", "false");
    expect(screen.getByTestId("player-b")).toHaveAttribute("data-preload", "true");
    expect(screen.getByTestId("player-c")).toHaveAttribute("data-preload", "false");
    show(1);
    expect(screen.getByTestId("player-c")).toHaveAttribute("data-preload", "true");
    expect(screen.getByTestId("player-b")).toHaveAttribute("data-preload", "false");
  });

  it("keeps a video only on slides near the one on screen", async () => {
    get.mockResolvedValue(page(["a", "b", "c", "d", "e", "f", "g"]));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(7));
    expect(screen.queryByTestId("player-d")).not.toBeInTheDocument();
    show(5);
    expect(screen.queryByTestId("player-a")).not.toBeInTheDocument();
    expect(screen.getByTestId("player-g")).toBeInTheDocument();
    expect(screen.getByTestId("player-d")).toBeInTheDocument();
  });
});

describe("ReelFeed unavailable reels", () => {
  it("shows a state for a hidden reel and keyboard navigation skips it", async () => {
    const hidden = { data: { items: [reel("a"), reel("h", { status: "HIDDEN", media: null }), reel("c")], nextCursor: null, refreshed: false }, response: { status: 200 } };
    get.mockResolvedValue(hidden);
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(3));
    expect(screen.getByText("This reel is no longer available")).toBeInTheDocument();
    expect(screen.queryByTestId("player-h")).not.toBeInTheDocument();
    await userEvent.keyboard("{ArrowDown}");
    expect(scrolled).toEqual(["c"]);
  });

  it("turns the reel on screen into that state when it is found to be gone, and moves on from it", async () => {
    get.mockResolvedValue(page(["a", "b", "c"]));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(3));
    act(() => markReelUnavailable("b"));
    expect(screen.getByText("This reel is no longer available")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Next reel" }));
    expect(scrolled).toEqual(["c"]);
  });
});

describe("ReelFeed Following", () => {
  it("does not ask for For you while the session is being restored, so a member never gets the public ranking (it still holds creators they blocked)", async () => {
    session.status = "loading";
    get.mockResolvedValue(page(["a"]));
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const ui = () => (
      <QueryClientProvider client={client}>
        <ReelFeed kind="forYou" />
      </QueryClientProvider>
    );
    const view = render(ui());
    await new Promise((r) => setTimeout(r, 30));
    expect(get).not.toHaveBeenCalled();
    session.status = "signedIn";
    view.rerender(ui());
    await waitFor(() => expect(slides()).toHaveLength(1));
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("asks a signed-out visitor to sign in and calls nothing", () => {
    session.status = "signedOut";
    renderFeed(<ReelFeed kind="following" />);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", expect.stringContaining("/sign-in?next="));
    expect(get).not.toHaveBeenCalled();
  });

  it("reads the following feed for a signed-in member", async () => {
    get.mockResolvedValue(page(["f1"]));
    renderFeed(<ReelFeed kind="following" />);
    await waitFor(() => expect(slides()).toHaveLength(1));
    expect(get.mock.calls[0][0]).toBe("/v1/feed/following");
  });

  it("says so when nobody followed has posted", async () => {
    get.mockResolvedValue(page([]));
    renderFeed(<ReelFeed kind="following" />);
    expect(await screen.findByText("Nothing from the people you follow yet")).toBeInTheDocument();
  });
});

describe("ReelFeed keyboard", () => {
  it("moves down and up with the arrow keys and with J and K", async () => {
    get.mockResolvedValue(page(["a", "b", "c"]));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(3));
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.keyboard("j");
    await userEvent.keyboard("{ArrowUp}");
    await userEvent.keyboard("k");
    expect(scrolled).toEqual(["b", "c", "b", "a"]);
  });

  it("does not move past the last reel", async () => {
    get.mockResolvedValue(page(["a"]));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(1));
    await userEvent.keyboard("{ArrowDown}");
    expect(scrolled).toEqual([]);
  });

  it("M toggles sound for the whole session and Space pauses the reel on screen", async () => {
    get.mockResolvedValue(page(["a", "b"]));
    renderFeed(<ReelFeed kind="forYou" />);
    await waitFor(() => expect(slides()).toHaveLength(2));
    await userEvent.keyboard("m");
    expect(getReelMuted()).toBe(false);
    await userEvent.keyboard("m");
    expect(getReelMuted()).toBe(true);
    await userEvent.keyboard(" ");
    expect(playClicks).toHaveBeenCalledWith("a");
    show(1);
    await userEvent.keyboard(" ");
    expect(playClicks).toHaveBeenLastCalledWith("b");
  });

  it("leaves the keys alone while typing", async () => {
    get.mockResolvedValue(page(["a", "b"]));
    renderFeed(
      <>
        <input aria-label="note" />
        <ReelFeed kind="forYou" />
      </>,
    );
    await waitFor(() => expect(slides()).toHaveLength(2));
    await userEvent.click(screen.getByLabelText("note"));
    await userEvent.keyboard("jm ");
    expect(scrolled).toEqual([]);
    expect(getReelMuted()).toBe(true);
    expect(playClicks).not.toHaveBeenCalled();
  });
});
