import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/lib/upload", () => ({ useUpload: () => ({ start() {}, cancel() {}, reset() {}, progress: 0, state: "idle", assetId: null, error: null, urls: null }) }));

import { GigBuilder } from "./gig-builder";
import { gigPlan, studioGig } from "@/test/gig-support";
import { categories, fail, ok, renderWithClient, wire } from "@/test/studio-support";

function serve(gig: ReturnType<typeof studioGig>) {
  wire(api, {
    "GET /v1/studio/gigs/{id}": () => ok(gig),
    "GET /v1/categories": () => ok(categories()),
    "GET /v1/subscriptions/me": () => ok(gigPlan(1, 5)),
    "GET /v1/media/{id}": () => ok({ id: "a", status: "READY", urls: null }),
  });
}

beforeEach(() => {
  api.GET.mockReset();
});

describe("gig builder", () => {
  it("shows the title, the state and the five sections on one page", async () => {
    serve(studioGig({ status: "ACTIVE" }));
    renderWithClient(<GigBuilder gigId="g1" />);
    expect(await screen.findByRole("heading", { name: "Logo design" })).toBeInTheDocument();
    expect(screen.getByText("Active", { selector: "span" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Details", "Packages", "Gallery", "FAQs", "Publish"]);
    expect(screen.getByRole("link", { name: "All gigs" })).toHaveAttribute("href", "/studio/gigs");
    expect(screen.getByLabelText("Title")).toBeEnabled();
  });

  it("keeps a half-edited package while another tab is looked at", async () => {
    serve(studioGig());
    renderWithClient(<GigBuilder gigId="g1" />);
    await userEvent.click(await screen.findByRole("tab", { name: "Packages" }));
    await userEvent.clear(screen.getByLabelText("Basic price in rupees"));
    await userEvent.type(screen.getByLabelText("Basic price in rupees"), "2000");
    await userEvent.click(screen.getByRole("tab", { name: "FAQs" }));
    await userEvent.click(screen.getByRole("tab", { name: "Packages" }));
    expect(screen.getByLabelText("Basic price in rupees")).toHaveValue("2000");
  });

  it.each([
    ["HIDDEN", "Hidden by moderation", /hidden while a moderator looks at reports/],
    ["REMOVED", "Removed by moderation", /A moderator removed this gig/],
  ] as const)("shows a %s gig read-only with the reason", async (status, heading, reason) => {
    serve(studioGig({ status }));
    renderWithClient(<GigBuilder gigId="g1" />);
    expect(await screen.findByText(heading)).toBeInTheDocument();
    expect(screen.getAllByText(reason).length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Title")).toBeDisabled();
    expect(screen.getByLabelText("Basic price in rupees")).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save packages" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save questions" })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Upload cover")).not.toBeInTheDocument();
  });

  it("shows an error with a retry, and not found for a gig that is not the member's", async () => {
    wire(api, { "GET /v1/studio/gigs/{id}": () => fail(404, "GIG_NOT_FOUND") });
    const { unmount } = renderWithClient(<GigBuilder gigId="nope" />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
    unmount();
    wire(api, { "GET /v1/studio/gigs/{id}": () => fail(500, "INTERNAL") });
    renderWithClient(<GigBuilder gigId="g1" />);
    expect(await screen.findByRole("button", { name: "Retry" })).toBeInTheDocument();
  });
});
