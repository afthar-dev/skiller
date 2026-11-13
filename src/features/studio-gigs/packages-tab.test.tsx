import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

import { PackagesTab } from "./packages-tab";
import { pkg, studioGig } from "@/test/gig-support";
import { fail, ok, renderWithClient, wire } from "@/test/studio-support";

let data = studioGig();
const patch = (body: Record<string, unknown>) => ok({ ...data, ...body });
const section = (name: string) => screen.getByRole("region", { name });
const sent = () => (api.PATCH.mock.calls.at(-1)![1] as { body: { packages: Array<Record<string, unknown>> } }).body.packages;

beforeEach(() => {
  data = studioGig();
  wire(api, { "PATCH /v1/studio/gigs/{id}": (o) => patch(o.body as Record<string, unknown>) });
});

describe("gig packages", () => {
  it("shows Basic as required with no way to remove it, and Standard and Premium as optional", () => {
    renderWithClient(<PackagesTab gig={data} locked={false} />);
    expect(within(section("Basic package")).getByText("Required")).toBeInTheDocument();
    expect(within(section("Basic package")).queryByRole("button", { name: /Remove/ })).not.toBeInTheDocument();
    expect(within(section("Standard package")).getByRole("button", { name: "Add Standard package" })).toBeInTheDocument();
    expect(within(section("Premium package")).getByRole("button", { name: "Add Premium package" })).toBeInTheDocument();
    expect(screen.getByLabelText("Basic price in rupees")).toHaveValue("1500");
  });

  it("saves the packages together, one per tier in tier order, prices as paise", async () => {
    renderWithClient(<PackagesTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Add Premium package" }));
    await userEvent.click(screen.getByRole("button", { name: "Add Standard package" }));
    await userEvent.type(screen.getByLabelText("Standard price in rupees"), "2999.50");
    await userEvent.type(screen.getByLabelText("Premium price in rupees"), "5000");
    await userEvent.type(screen.getByLabelText("Standard features"), "Source files{Enter}  Print ready  {Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Save packages" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalled());
    const packages = sent();
    expect(packages.map((p) => p.tier)).toEqual(["BASIC", "STANDARD", "PREMIUM"]);
    expect(packages[0]).toMatchObject({ pricePaise: "150000", deliveryDays: 3, revisions: 1, features: ["PNG", "SVG"] });
    expect(packages[1]).toMatchObject({ name: "Standard", pricePaise: "299950", features: ["Source files", "Print ready"] });
    expect(packages[2]).toMatchObject({ pricePaise: "500000" });
    expect(await screen.findByText("Packages saved")).toBeInTheDocument();
  });

  it("sends only Basic after the others are removed, and never sends two of a tier", async () => {
    data = studioGig({ packages: [pkg("BASIC"), pkg("STANDARD"), pkg("PREMIUM")] });
    renderWithClient(<PackagesTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove Premium package" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove Standard package" }));
    await userEvent.click(screen.getByRole("button", { name: "Save packages" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalled());
    expect(sent().map((p) => p.tier)).toEqual(["BASIC"]);
    expect(screen.getAllByRole("button", { name: /^Add (Standard|Premium) package$/ })).toHaveLength(2);
  });

  it("sends nothing while a field is not an amount or a whole number, and says which package", async () => {
    renderWithClient(<PackagesTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Add Standard package" }));
    await userEvent.type(screen.getByLabelText("Standard price in rupees"), "a lot");
    await userEvent.click(screen.getByRole("button", { name: "Save packages" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Standard: enter the price in rupees/);
    await userEvent.clear(screen.getByLabelText("Standard price in rupees"));
    await userEvent.type(screen.getByLabelText("Standard price in rupees"), "100");
    await userEvent.clear(screen.getByLabelText("Standard delivery in days"));
    await userEvent.type(screen.getByLabelText("Standard delivery in days"), "0");
    await userEvent.click(screen.getByRole("button", { name: "Save packages" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/Standard: enter the delivery time/);
    expect(api.PATCH).not.toHaveBeenCalled();
  });

  it("shows GIG_PRICE_INVALID with the API limits, beside the package that was refused", async () => {
    wire(api, { "PATCH /v1/studio/gigs/{id}": () => fail(422, "GIG_PRICE_INVALID", { field: "packages[1].pricePaise", minPaise: "9900", maxPaise: "100000000" }) });
    renderWithClient(<PackagesTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Add Standard package" }));
    await userEvent.type(screen.getByLabelText("Standard price in rupees"), "10");
    await userEvent.click(screen.getByRole("button", { name: "Save packages" }));
    const alert = await within(section("Standard package")).findByRole("alert");
    expect(alert).toHaveTextContent("A package price must be between ₹99 and ₹10,00,000.");
    expect(screen.getByLabelText("Standard price in rupees")).toHaveAttribute("aria-invalid", "true");
    expect(within(section("Basic package")).queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows other refusals from the API", async () => {
    wire(api, { "PATCH /v1/studio/gigs/{id}": () => fail(409, "GIG_STATE_INVALID", null, "This gig is under review or taken down and cannot be edited") });
    renderWithClient(<PackagesTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Save packages" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This gig is under review or taken down and cannot be edited");
  });

  it("is read-only when the gig is locked", () => {
    renderWithClient(<PackagesTab gig={studioGig({ status: "HIDDEN" })} locked />);
    expect(screen.getByLabelText("Basic price in rupees")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save packages" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add Standard/ })).not.toBeInTheDocument();
  });
});
