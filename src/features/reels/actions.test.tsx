import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";

const put = vi.fn();
const del = vi.fn();
const post = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { PUT: (...a: unknown[]) => put(...a), DELETE: (...a: unknown[]) => del(...a), POST: (...a: unknown[]) => post(...a) } };
});
const toast = { error: vi.fn(), success: vi.fn() };
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toast.error(...a), success: (...a: unknown[]) => toast.success(...a) } }));
const session = { status: "signedIn" as "signedIn" | "signedOut" };
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: session.status, me: null }) }));

import { LikeButton, SaveButton, ShareButton } from "./actions";
import { isReelUnavailable, resetAvailability, useAvailability } from "./availability";
import { resetEngagement } from "./engagement";
import { LinkCard } from "./link-card";

const ok = (data: unknown) => ({ data, response: { status: 200 } });
const failWith = (status: number) => ({ error: { error: { code: status === 404 ? "NOT_FOUND" : "INTERNAL", message: "m", details: null }, requestId: "r" }, response: { status } });

beforeEach(() => {
  put.mockReset();
  del.mockReset();
  post.mockReset();
  toast.error.mockReset();
  toast.success.mockReset();
  session.status = "signedIn";
  resetEngagement();
  resetAvailability();
});

describe("LikeButton", () => {
  it("flips at once, then shows the API's count", async () => {
    let answer!: (v: unknown) => void;
    put.mockReturnValue(new Promise((r) => (answer = r)));
    render(<LikeButton reel={reel("r1")} />);
    const button = screen.getByRole("button", { name: "Like, 5 likes" });
    expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(button);
    expect(screen.getByRole("button", { name: "Unlike, 6 likes" })).toHaveAttribute("aria-pressed", "true");
    await act(async () => answer(ok({ liked: true, likeCount: 12 })));
    await waitFor(() => expect(screen.getByRole("button", { name: "Unlike, 12 likes" })).toBeInTheDocument());
  });

  it("goes back and says why when the request fails", async () => {
    put.mockResolvedValue(failWith(500));
    render(<LikeButton reel={reel("r1")} />);
    await userEvent.click(screen.getByRole("button", { name: "Like, 5 likes" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Like, 5 likes" })).toHaveAttribute("aria-pressed", "false"));
    expect(toast.error).toHaveBeenCalled();
  });

  it("marks the reel unavailable when the API says it is gone", async () => {
    put.mockResolvedValue(failWith(404));
    function Probe() {
      const state = useAvailability();
      return <p>{isReelUnavailable(state, { id: "r1", status: "PUBLISHED" }) ? "gone" : "here"}</p>;
    }
    render(
      <>
        <LikeButton reel={reel("r1")} />
        <Probe />
      </>,
    );
    expect(screen.getByText("here")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /^Like/ }));
    expect(await screen.findByText("gone")).toBeInTheDocument();
  });

  it("asks a visitor who is not signed in to sign in, and sends nothing", async () => {
    session.status = "signedOut";
    render(<LikeButton reel={reel("r1")} />);
    const link = screen.getByRole("link", { name: /^Like/ });
    expect(link).toHaveAttribute("href", "/sign-in?next=%2Freels%2Fr1");
    await userEvent.click(link);
    expect(put).not.toHaveBeenCalled();
  });
});

describe("SaveButton", () => {
  it("saves and unsaves", async () => {
    put.mockResolvedValue(ok({ saved: true, saveCount: 2 }));
    del.mockResolvedValue(ok({ saved: false, saveCount: 1 }));
    render(<SaveButton reel={reel("r1")} />);
    await userEvent.click(screen.getByRole("button", { name: "Save, 1 saves" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Remove from saved, 2 saves" })).toBeInTheDocument());
    await userEvent.click(screen.getByRole("button", { name: /^Remove from saved/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Save, 1 saves" })).toBeInTheDocument());
  });
});

describe("ShareButton", () => {
  it("copies the link, says so and records one share", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    post.mockResolvedValue(ok({ counted: true, shareCount: 1 }));
    render(<ShareButton reel={reel("r1")} />);
    await userEvent.click(screen.getByRole("button", { name: /^Share/ }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Link copied"));
    expect(writeText).toHaveBeenCalledWith("http://site.test/reels/r1");
    expect(post).toHaveBeenCalledTimes(1);
    await act(async () => void (await Promise.resolve()));
    expect(screen.getByRole("button", { name: "Share, 1 shares" })).toBeInTheDocument();
  });
});

describe("LinkCard", () => {
  const course = { id: "c1", slug: "dovetails", title: "Dovetails for beginners", pricePaise: "49900", thumbnail: { "256": "https://media.test/c1.webp" } };

  it("links to the course and tells the API once per tap", async () => {
    post.mockResolvedValue({ data: { counted: true }, response: { status: 202 } });
    render(<LinkCard reel={reel("r1", { course })} />);
    const link = screen.getByRole("link", { name: /Dovetails for beginners/ });
    expect(link).toHaveAttribute("href", "/courses/dovetails");
    expect(link).toHaveTextContent("₹499");
    await userEvent.click(link);
    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/v1/reels/{id}/link-click", expect.objectContaining({ params: { path: { id: "r1" } }, keepalive: true }));
    await userEvent.click(link);
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("still opens the course when the beacon fails", async () => {
    post.mockRejectedValue(new Error("offline"));
    render(<LinkCard reel={reel("r1", { course })} />);
    await userEvent.click(screen.getByRole("link", { name: /Dovetails/ }));
    expect(screen.getByRole("link", { name: /Dovetails/ })).toHaveAttribute("href", "/courses/dovetails");
  });

  it("shows a gig without a course beacon, and nothing for a reel with no link", async () => {
    const gig = { id: "g1", slug: "logo-design", title: "Logo design", startingPricePaise: "150000", cover: null };
    const { rerender, container } = render(<LinkCard reel={reel("r1", { gig })} />);
    const gigLink = screen.getByRole("link", { name: /Logo design/ });
    expect(gigLink).toHaveAttribute("href", "/gigs/logo-design");
    await userEvent.click(gigLink);
    expect(post).not.toHaveBeenCalled();
    expect(screen.getByText("From ₹1,500")).toBeInTheDocument();
    rerender(<LinkCard reel={reel("r1")} />);
    expect(container).toBeEmptyDOMElement();
  });
});
