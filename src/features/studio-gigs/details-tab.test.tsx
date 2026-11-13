import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

import { DetailsTab } from "./details-tab";
import { studioGig } from "@/test/gig-support";
import { categories, fail, ok, renderWithClient, wire } from "@/test/studio-support";

let data = studioGig();

function routes(patch: (body: Record<string, unknown>) => unknown) {
  wire(api, { "GET /v1/categories": () => ok(categories()), "PATCH /v1/studio/gigs/{id}": (o) => patch(o.body as Record<string, unknown>) });
}

beforeEach(() => {
  data = studioGig();
});

describe("gig details autosave", () => {
  it("saves a text field when it loses focus and shows Saved", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab gig={data} locked={false} />);
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Brand identity");
    expect(api.PATCH).not.toHaveBeenCalled();
    await userEvent.tab();
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/gigs/{id}", { params: { path: { id: "g1" } }, body: { title: "Brand identity" } }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("sends nothing when the text did not change", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab gig={data} locked={false} />);
    await userEvent.click(screen.getByLabelText("Title"));
    await userEvent.tab();
    expect(api.PATCH).not.toHaveBeenCalled();
  });

  it("shows why a save failed, and tries again on the next blur", async () => {
    let calls = 0;
    routes((body) => (++calls === 1 ? fail(500, "INTERNAL") : ok({ ...data, ...body })));
    renderWithClient(<DetailsTab gig={data} locked={false} />);
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Brand identity");
    await userEvent.tab();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Not saved/);
    await userEvent.click(title);
    await userEvent.tab();
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("does not send a title that is too short", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab gig={data} locked={false} />);
    const title = screen.getByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "ab");
    await userEvent.tab();
    expect(await screen.findByRole("alert")).toHaveTextContent(/at least 3 characters/);
    expect(api.PATCH).not.toHaveBeenCalled();
  });

  it("lists the lines the API found unsafe in the description", async () => {
    routes(() => fail(422, "MARKDOWN_UNSAFE", { issues: [{ line: 2, kind: "html", value: "<b>" }] }));
    renderWithClient(<DetailsTab gig={data} locked={false} />);
    const description = screen.getByLabelText("Description");
    await userEvent.clear(description);
    await userEvent.type(description, "a{Enter}<b>");
    await userEvent.tab();
    expect(await screen.findByText(/Line 2: raw HTML is not allowed/)).toBeInTheDocument();
  });

  it("saves the category when it changes and the tags as a clean list", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab gig={data} locked={false} />);
    await screen.findByRole("option", { name: "Music" });
    await userEvent.selectOptions(screen.getByLabelText("Category"), "cat2");
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/gigs/{id}", { params: { path: { id: "g1" } }, body: { categoryId: "cat2" } }));
    const tags = screen.getByLabelText("Tags");
    await userEvent.clear(tags);
    await userEvent.type(tags, "Logo, brand ,logo,");
    await userEvent.tab();
    await waitFor(() => expect(api.PATCH).toHaveBeenLastCalledWith("/v1/studio/gigs/{id}", { params: { path: { id: "g1" } }, body: { tags: ["logo", "brand"] } }));
  });

  it("is read-only when the gig is locked", () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab gig={data} locked />);
    expect(screen.getByLabelText("Title")).toBeDisabled();
    expect(screen.getByLabelText("Description")).toBeDisabled();
  });
});
