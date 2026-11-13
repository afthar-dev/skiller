import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import { PublishTab } from "./publish-tab";
import { gigPlan, studioGig } from "@/test/gig-support";
import { fail, gone, ok, renderWithClient, wire } from "@/test/studio-support";

let plan = gigPlan(1, 5);
const base = (extra: Parameters<typeof wire>[1] = {}) => wire(api, { "GET /v1/subscriptions/me": () => ok(plan), ...extra });

beforeEach(() => {
  plan = gigPlan(1, 5);
  push.mockReset();
  base();
});

describe("publishing a gig", () => {
  it("puts a draft live and shows it as live with a link to the page", async () => {
    base({ "POST /v1/studio/gigs/{id}/activate": () => ok(studioGig({ status: "ACTIVE" })) });
    renderWithClient(<PublishTab gig={studioGig()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Put gig live" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/studio/gigs/{id}/activate", { params: { path: { id: "g1" } } }));
  });

  it("lists what is missing from GIG_NOT_PUBLISHABLE as a checklist", async () => {
    base({
      "POST /v1/studio/gigs/{id}/activate": () =>
        fail(422, "GIG_NOT_PUBLISHABLE", { reasons: [{ code: "NO_DESCRIPTION", message: "Describe what you offer" }, { code: "NO_COVER", message: "Add a cover picture" }] }),
    });
    renderWithClient(<PublishTab gig={studioGig()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Put gig live" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Describe what you offer");
    expect(alert).toHaveTextContent("Add a cover picture");
    expect(alert.querySelectorAll("li")).toHaveLength(2);
  });

  it("shows the plan slots and blocks going live when they are all used", async () => {
    plan = gigPlan(5, 5);
    renderWithClient(<PublishTab gig={studioGig()} />);
    expect(await screen.findByText(/no free slot/)).toBeInTheDocument();
    expect(screen.getByText(/Active gigs on your plan/)).toHaveTextContent("5 of 5");
    expect(screen.getByRole("button", { name: "Put gig live" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "see plans" })).toHaveAttribute("href", "/settings/plan");
  });

  it("shows the count while there is room", async () => {
    renderWithClient(<PublishTab gig={studioGig({ status: "PAUSED" })} />);
    expect(await screen.findByText(/Active gigs on your plan/)).toHaveTextContent("1 of 5");
    expect(screen.getByRole("button", { name: "Resume gig" })).toBeEnabled();
  });

  it("explains a refusal by the plan limit with a link to the plans", async () => {
    base({ "POST /v1/studio/gigs/{id}/activate": () => fail(403, "ENTITLEMENT_LIMIT_REACHED", { key: "max_active_gigs", limit: 5 }) });
    renderWithClient(<PublishTab gig={studioGig()} />);
    await userEvent.click(await screen.findByRole("button", { name: "Put gig live" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your plan allows 5 active gigs");
    expect(screen.getByRole("link", { name: "See plans" })).toHaveAttribute("href", "/settings/plan");
  });

  it("pauses a live gig", async () => {
    base({ "POST /v1/studio/gigs/{id}/pause": () => ok(studioGig({ status: "PAUSED" })) });
    renderWithClient(<PublishTab gig={studioGig({ status: "ACTIVE" })} />);
    expect(screen.getByRole("link", { name: "View the gig page" })).toHaveAttribute("href", "/gigs/logo-design");
    await userEvent.click(screen.getByRole("button", { name: "Pause gig" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/studio/gigs/{id}/pause", { params: { path: { id: "g1" } } }));
  });

  it("shows the API message for GIG_STATE_INVALID and reads the gig again", async () => {
    base({
      "POST /v1/studio/gigs/{id}/activate": () => fail(409, "GIG_STATE_INVALID", null, "This gig is under review or taken down and cannot go live"),
      "GET /v1/studio/gigs/{id}": () => ok(studioGig({ status: "HIDDEN" })),
    });
    const { client } = renderWithClient(<PublishTab gig={studioGig()} />);
    client.setQueryData(["studio", "gig", "g1"], studioGig());
    const reload = vi.spyOn(client, "invalidateQueries");
    await userEvent.click(await screen.findByRole("button", { name: "Put gig live" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This gig is under review or taken down and cannot go live");
    await waitFor(() => expect(reload).toHaveBeenCalledWith({ queryKey: ["studio", "gig", "g1"] }));
  });

  it("shows hidden and removed gigs read-only: the reason, no way to go live, delete still there", () => {
    const { unmount } = renderWithClient(<PublishTab gig={studioGig({ status: "HIDDEN" })} />);
    expect(screen.getByRole("note")).toHaveTextContent(/hidden while a moderator looks at reports/);
    expect(screen.queryByRole("button", { name: /live|Resume|Pause/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Delete gig/ })).toBeInTheDocument();
    unmount();
    renderWithClient(<PublishTab gig={studioGig({ status: "REMOVED" })} />);
    expect(screen.getByRole("note")).toHaveTextContent(/A moderator removed this gig/);
    expect(screen.queryByRole("button", { name: /live|Resume|Pause/ })).not.toBeInTheDocument();
  });

  it("asks before deleting, deletes only when confirmed, then leaves the gig", async () => {
    base({ "DELETE /v1/studio/gigs/{id}": () => gone() });
    renderWithClient(<PublishTab gig={studioGig()} />);
    await userEvent.click(screen.getByRole("button", { name: "Delete gig Logo design" }));
    expect(screen.getByText(/cannot be brought back/)).toBeInTheDocument();
    expect(api.DELETE).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Keep" }));
    expect(api.DELETE).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Delete gig Logo design" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete gig" }));
    await waitFor(() => expect(api.DELETE).toHaveBeenCalledWith("/v1/studio/gigs/{id}", { params: { path: { id: "g1" } } }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/gigs"));
  });
});
