import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { card } from "@/test/gig-support";

const get = vi.fn();
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api: { GET: (...a: unknown[]) => get(...a) } }));

import { LoadMore } from "./load-more";

const page = (ids: string[], nextCursor: string | null) => ({ data: { items: ids.map((id) => card(id)), nextCursor }, response: { status: 200 } });
beforeEach(() => get.mockReset());

describe("gig catalog paging", () => {
  it("asks with the signed cursor and the same filters, and never shows a gig twice", async () => {
    get.mockResolvedValueOnce(page(["b", "c"], "cur-2")).mockResolvedValueOnce(page(["c", "d"], null));
    render(<LoadMore query={{ q: "logo", sort: "newest" }} cursor="cur-1" shown={["a", "b"]} />);
    await userEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(1));
    expect(get.mock.calls[0][1].params.query).toEqual({ q: "logo", sort: "newest", limit: 12, cursor: "cur-1" });
    await userEvent.click(screen.getByRole("button", { name: "Load more" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(2));
    expect(get.mock.calls[1][1].params.query).toMatchObject({ cursor: "cur-2" });
    expect(screen.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual(["/gigs/gig-c", "/gigs/gig-d"]);
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("shows an error with a retry that asks again with the same cursor", async () => {
    get
      .mockResolvedValueOnce({ error: { error: { code: "INTERNAL", message: "m", details: null }, requestId: "r1" }, response: { status: 500 } })
      .mockResolvedValueOnce(page(["x"], null));
    render(<LoadMore query={{ sort: "relevance" }} cursor="cur-1" shown={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Load more" }));
    await userEvent.click(await screen.findByRole("button", { name: "Retry" }));
    await waitFor(() => expect(screen.getAllByRole("article")).toHaveLength(1));
    expect(get.mock.calls[1][1].params.query.cursor).toBe("cur-1");
  });
});
