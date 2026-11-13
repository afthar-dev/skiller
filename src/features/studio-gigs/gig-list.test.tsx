import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { GigList, GigsSummary } from "./gig-list";
import { gigPlan, studioGig } from "@/test/gig-support";
import { categories, fail, ok, renderWithClient, wire } from "@/test/studio-support";

function routes(extra: Parameters<typeof wire>[1] = {}, items = [studioGig()], plan = gigPlan(2, 5)) {
  wire(api, {
    "GET /v1/studio/gigs": () => ok({ items, nextCursor: null }),
    "GET /v1/subscriptions/me": () => ok(plan),
    "GET /v1/categories": () => ok(categories()),
    ...extra,
  });
}

beforeEach(() => push.mockReset());

describe("studio gigs list", () => {
  it("lists every gig with its state as a word, and how many active gigs the plan allows", async () => {
    routes({}, [
      studioGig({ id: "g1", title: "Logo design", status: "ACTIVE" }),
      studioGig({ id: "g2", title: "Poster", status: "DRAFT" }),
      studioGig({ id: "g3", title: "Banner", status: "PAUSED" }),
      studioGig({ id: "g4", title: "Flyer", status: "HIDDEN" }),
      studioGig({ id: "g5", title: "Card", status: "REMOVED" }),
    ]);
    renderWithClient(<GigList />);
    expect(await screen.findByRole("link", { name: "Logo design" })).toHaveAttribute("href", "/studio/gigs/g1");
    for (const word of ["Active", "Draft", "Paused", "Hidden", "Removed"]) expect(screen.getByText(word, { selector: "span" })).toBeInTheDocument();
    expect(await screen.findByText("2 of 5 active gigs on your plan")).toBeInTheDocument();
    expect(screen.getByText(/hidden while a moderator looks at reports/)).toBeInTheDocument();
    expect(screen.getByText(/A moderator removed this gig/)).toBeInTheDocument();
    expect(screen.getAllByText("From ₹1,500")).toHaveLength(5);
  });

  it("says so when there are no gigs, and shows an error with a retry", async () => {
    routes({}, []);
    const { unmount } = renderWithClient(<GigList />);
    expect(await screen.findByText("No gigs yet")).toBeInTheDocument();
    unmount();
    routes({ "GET /v1/studio/gigs": () => fail(500, "INTERNAL") });
    renderWithClient(<GigList />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("creates a draft with the Basic package the API requires, then opens it", async () => {
    routes({ "POST /v1/studio/gigs": (o) => ok(studioGig({ id: "new1", title: (o.body as { title: string }).title }), 201) });
    renderWithClient(<GigList />);
    await userEvent.click(await screen.findByRole("button", { name: "Create gig" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Title"), "  Logo design  ");
    await userEvent.type(within(dialog).getByLabelText("Price in rupees"), "1500.50");
    await userEvent.clear(within(dialog).getByLabelText("Delivery in days"));
    await userEvent.type(within(dialog).getByLabelText("Delivery in days"), "5");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalled());
    expect(api.POST).toHaveBeenCalledWith("/v1/studio/gigs", {
      body: { title: "Logo design", categoryId: "cat1", packages: [{ tier: "BASIC", name: "Basic", pricePaise: "150050", deliveryDays: 5, revisions: 1 }] },
    });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/gigs/new1"));
  });

  it("sends nothing for a short title or a price that is not an amount", async () => {
    routes();
    renderWithClient(<GigList />);
    await userEvent.click(await screen.findByRole("button", { name: "Create gig" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Title"), "ab");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/at least 3 characters/);
    await userEvent.type(within(dialog).getByLabelText("Title"), "c");
    await userEvent.type(within(dialog).getByLabelText("Price in rupees"), "lots");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(/in rupees/);
    expect(api.POST).not.toHaveBeenCalled();
  });

  it("shows the API price limits when the Basic price is refused", async () => {
    routes({ "POST /v1/studio/gigs": () => fail(422, "GIG_PRICE_INVALID", { field: "packages[0].pricePaise", minPaise: "9900", maxPaise: "100000000" }) });
    renderWithClient(<GigList />);
    await userEvent.click(await screen.findByRole("button", { name: "Create gig" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Title"), "Logo design");
    await userEvent.type(within(dialog).getByLabelText("Price in rupees"), "5");
    await userEvent.click(within(dialog).getByRole("button", { name: "Create draft" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("A package price must be between ₹99 and ₹10,00,000.");
    expect(push).not.toHaveBeenCalled();
  });
});

describe("studio home gigs", () => {
  it("shows the first gigs and a way to all of them", async () => {
    routes({}, [1, 2, 3, 4].map((n) => studioGig({ id: `g${n}`, title: `Gig ${n}` })));
    renderWithClient(<GigsSummary />);
    expect(await screen.findByRole("link", { name: "Gig 1" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Gig 4" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "All gigs" })).toHaveAttribute("href", "/studio/gigs");
  });

  it("invites a first gig when there is none", async () => {
    routes({}, []);
    renderWithClient(<GigsSummary />);
    expect(await screen.findByRole("link", { name: "Create a gig" })).toHaveAttribute("href", "/studio/gigs");
  });
});
