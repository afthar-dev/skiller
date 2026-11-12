import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

import { PricingTab } from "./pricing-tab";
import { course, fail, ok, renderWithClient, wire } from "@/test/studio-support";

let data = course();

function routes(patch: (body: Record<string, unknown>) => unknown) {
  wire(api, { "GET /v1/studio/courses/{id}": () => ok(data), "PATCH /v1/studio/courses/{id}": (o) => patch(o.body as Record<string, unknown>) });
}

beforeEach(() => {
  data = course();
});

describe("pricing tab", () => {
  it("shows the price the API holds and saves a new one as paise", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<PricingTab courseId="c1" />);
    expect(await screen.findByText("₹499")).toBeInTheDocument();
    const input = screen.getByLabelText("Price in rupees");
    expect(input).toHaveValue("499");
    await userEvent.clear(input);
    await userEvent.type(input, "649.50");
    await userEvent.click(screen.getByRole("button", { name: "Save price" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}", { params: { path: { id: "c1" } }, body: { pricePaise: "64950" } }));
    expect(await screen.findByText("Price saved")).toBeInTheDocument();
    expect(await screen.findByText("₹649.50")).toBeInTheDocument();
  });

  it("makes a course free with 0", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<PricingTab courseId="c1" />);
    const input = await screen.findByLabelText("Price in rupees");
    await userEvent.clear(input);
    await userEvent.type(input, "0");
    await userEvent.click(screen.getByRole("button", { name: "Save price" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}", { params: { path: { id: "c1" } }, body: { pricePaise: "0" } }));
    expect(await screen.findByText("Free")).toBeInTheDocument();
  });

  it("does not send text that is not an amount", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<PricingTab courseId="c1" />);
    const input = await screen.findByLabelText("Price in rupees");
    await userEvent.clear(input);
    await userEvent.type(input, "5 hundred");
    await userEvent.click(screen.getByRole("button", { name: "Save price" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/in rupees/);
    expect(api.PATCH).not.toHaveBeenCalled();
  });

  it("explains the range when the API refuses a price", async () => {
    routes(() => fail(422, "COURSE_PRICE_INVALID", { minPaise: "9900", maxPaise: "10000000" }));
    renderWithClient(<PricingTab courseId="c1" />);
    const input = await screen.findByLabelText("Price in rupees");
    await userEvent.clear(input);
    await userEvent.type(input, "5");
    await userEvent.click(screen.getByRole("button", { name: "Save price" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A course is free or costs between ₹99 and ₹1,00,000.");
  });

  it("is read-only while in review", async () => {
    data = course({ status: "IN_REVIEW" });
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<PricingTab courseId="c1" />);
    expect(await screen.findByLabelText("Price in rupees")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save price" })).not.toBeInTheDocument();
  });
});
