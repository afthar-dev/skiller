import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { card } from "@/test/gig-support";

const publicFetch = vi.fn();
vi.mock("@/lib/api/server", () => ({ publicFetch: (...a: unknown[]) => publicFetch(...a), visitorIp: async () => "203.0.113.9" }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { parseGigParams } from "./filters";
import { GigsView } from "./gigs-view";

const categories = { items: [{ id: "cat1", slug: "design", name: "Design" }] };
const serve = (page: unknown) =>
  publicFetch.mockImplementation(async (path: string) => {
    if (path === "/v1/categories") return categories;
    if (path.startsWith("/v1/gigs")) return page;
    return null;
  });
const gigsCall = () => publicFetch.mock.calls.find((c) => String(c[0]).startsWith("/v1/gigs"))!;
/** The filters shown from 768 px: the second copy of the fields (the first is in the closed phone sheet). */
const inlineFilters = () => screen.getByRole("search").parentElement!.parentElement!.querySelector(".md\\:flex") as HTMLElement;

beforeEach(() => {
  publicFetch.mockReset();
  push.mockReset();
});

describe("gig catalog", () => {
  it("asks the API with the filters from the url, the page size and the visitor address", async () => {
    serve({ items: [card("a")], nextCursor: null });
    render(await GigsView({ query: parseGigParams({ q: "logo", category: "design", minPrice: "10000", maxPrice: "99900", sort: "price_asc" }), basePath: "/gigs" }));
    const [path, options] = gigsCall();
    expect(path).toBe("/v1/gigs?q=logo&category=design&minPrice=10000&maxPrice=99900&sort=price_asc&limit=12");
    expect(options).toMatchObject({ revalidate: 0, clientIp: "203.0.113.9" });
  });

  it("lists gigs as cards that link to the gig, with the seller and the API starting price", async () => {
    serve({ items: [card("a", { startingPricePaise: "150000" }), card("b", { startingPricePaise: null })], nextCursor: null });
    render(await GigsView({ query: parseGigParams({}), basePath: "/gigs" }));
    expect(screen.getByRole("link", { name: "Gig a" })).toHaveAttribute("href", "/gigs/gig-a");
    expect(screen.getByText("₹1,500")).toBeInTheDocument();
    expect(screen.getByText("Price on request")).toBeInTheDocument();
    expect(screen.getAllByText("Ada Lovelace")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();
  });

  it("offers Load more when the API has another page", async () => {
    serve({ items: [card("a")], nextCursor: "cur-1" });
    render(await GigsView({ query: parseGigParams({}), basePath: "/gigs" }));
    expect(screen.getByRole("button", { name: "Load more" })).toBeInTheDocument();
  });

  it("says what is empty, and offers to clear filters only when some are on", async () => {
    serve({ items: [], nextCursor: null });
    const { unmount } = render(await GigsView({ query: parseGigParams({}), basePath: "/gigs" }));
    expect(screen.getByText("No gigs yet")).toBeInTheDocument();
    unmount();
    render(await GigsView({ query: parseGigParams({ q: "zzz" }), basePath: "/gigs" }));
    expect(screen.getByText("No gigs match")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Clear filters" })[0]).toHaveAttribute("href", "/gigs");
  });

  it("shows an error state when the API fails", async () => {
    publicFetch.mockImplementation(async (path: string) => {
      if (path === "/v1/categories") return categories;
      throw new Error("down");
    });
    render(await GigsView({ query: parseGigParams({}), basePath: "/gigs" }));
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });

  it("turns the filter controls into url parameters, and a price in rupees into paise", async () => {
    serve({ items: [], nextCursor: null });
    render(await GigsView({ query: parseGigParams({ q: "logo" }), basePath: "/gigs" }));
    const inline = inlineFilters();
    await userEvent.click(within(inline).getByRole("button", { name: "Design" }));
    expect(push).toHaveBeenLastCalledWith("/gigs?q=logo&category=design");
    await userEvent.type(within(inline).getByLabelText("Lowest price in rupees"), "500");
    await userEvent.type(within(inline).getByLabelText("Highest price in rupees"), "1500.50");
    await userEvent.click(within(inline).getByRole("button", { name: "Apply" }));
    expect(push).toHaveBeenLastCalledWith("/gigs?q=logo&minPrice=50000&maxPrice=150050");
    await userEvent.click(within(inline).getByRole("button", { name: "Price: low to high" }));
    expect(push).toHaveBeenLastCalledWith("/gigs?q=logo&sort=price_asc");
  });

  it("shows the filters of the url back in the controls", async () => {
    serve({ items: [], nextCursor: null });
    render(await GigsView({ query: parseGigParams({ category: "design", minPrice: "50000", maxPrice: "150050", sort: "newest" }), basePath: "/gigs" }));
    const inline = inlineFilters();
    expect(within(inline).getByRole("button", { name: "Design" })).toHaveAttribute("aria-pressed", "true");
    expect(within(inline).getByRole("button", { name: "Newest" })).toHaveAttribute("aria-pressed", "true");
    expect(within(inline).getByLabelText("Lowest price in rupees")).toHaveValue("500");
    expect(within(inline).getByLabelText("Highest price in rupees")).toHaveValue("1500.50");
  });

  it("refuses a lowest price above the highest without navigating", async () => {
    serve({ items: [], nextCursor: null });
    render(await GigsView({ query: parseGigParams({}), basePath: "/gigs" }));
    const inline = inlineFilters();
    await userEvent.type(within(inline).getByLabelText("Lowest price in rupees"), "900");
    await userEvent.type(within(inline).getByLabelText("Highest price in rupees"), "100");
    await userEvent.click(within(inline).getByRole("button", { name: "Apply" }));
    expect(within(inline).getByRole("alert")).toHaveTextContent(/above the highest/);
    expect(push).not.toHaveBeenCalled();
  });

  it("searches by the words typed", async () => {
    serve({ items: [], nextCursor: null });
    render(await GigsView({ query: parseGigParams({ sort: "newest" }), basePath: "/gigs" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Search gigs" }), "  poster  {Enter}");
    expect(push).toHaveBeenLastCalledWith("/gigs?q=poster&sort=newest");
  });
});
