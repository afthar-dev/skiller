import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { card } from "@/test/gig-support";

const get = vi.fn();
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api: { GET: (...a: unknown[]) => get(...a) } }));

import { ProfileGigs } from "./profile-gigs";

const wrap = (ui: React.ReactElement) => render(<QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>{ui}</QueryClientProvider>);
const page = (ids: string[], nextCursor: string | null) => ({ data: { items: ids.map((id) => card(id)), nextCursor }, response: { status: 200 } });
beforeEach(() => get.mockReset());

describe("profile Gigs tab", () => {
  it("lists the seller gigs as links to the gig and pages with the API cursor, once each", async () => {
    get.mockResolvedValueOnce(page(["a", "b"], "cur-1")).mockResolvedValueOnce(page(["b", "c"], null));
    wrap(<ProfileGigs handle="Ada" />);
    expect((await screen.findAllByRole("link")).map((l) => l.getAttribute("href"))).toEqual(["/gigs/gig-a", "/gigs/gig-b"]);
    expect(get.mock.calls[0][1].params.path).toEqual({ handle: "Ada" });
    await userEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(screen.getAllByRole("link")).toHaveLength(3));
    expect(get.mock.calls[1][1].params.query).toMatchObject({ cursor: "cur-1" });
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("says so when there are no gigs, and shows an error with a retry", async () => {
    get.mockResolvedValueOnce(page([], null));
    const { unmount } = wrap(<ProfileGigs handle="Ada" />);
    expect(await screen.findByText("No gigs yet")).toBeInTheDocument();
    unmount();
    get
      .mockResolvedValueOnce({ error: { error: { code: "INTERNAL", message: "m", details: null }, requestId: "r1" }, response: { status: 500 } })
      .mockResolvedValueOnce(page(["a"], null));
    wrap(<ProfileGigs handle="Bea" />);
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    expect(await screen.findByRole("link", { name: "Gig a" })).toBeInTheDocument();
  });
});
