import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

let permissions = ["campaign.manage"];
let myId = "admin-a";
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions, user: { id: myId } } }) }));

let url = "/admin/campaigns";
const push = vi.fn((next: string) => {
  url = next;
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => url.split("?")[0],
  useSearchParams: () => new URLSearchParams(url.split("?")[1] ?? ""),
}));

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { CampaignDetail } from "./campaign-detail";
import { CampaignsList } from "./campaigns-list";

const campaign = (over: Record<string, unknown> = {}) => ({
  id: "cm1", name: "Spring sale", subject: "Big news", bodyMarkdown: "Hello **there**", segment: { interests: ["design"] }, status: "DRAFT", scheduledAt: null, startedAt: null, finishedAt: null, audienceSize: null,
  createdById: "admin-a", lastEditedById: "admin-a", approvedById: null, approvedAt: null, stats: { delivered: 0, opened: 0, clicked: 0, bounced: 0, complained: 0, failed: 0, unknown: 0 },
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z", recipients: { SENT: 4 }, skipped: { unsubscribed: 1 }, ...over,
});

let current = campaign();
function routes(extra: Record<string, Handler> = {}) {
  wire(api, { "GET /v1/admin/campaigns/{id}": () => ok(current), ...extra });
}

beforeEach(() => {
  url = "/admin/campaigns";
  push.mockClear();
  permissions = ["campaign.manage"];
  myId = "admin-a";
  current = campaign();
  routes();
});

describe("campaign list", () => {
  it("lists campaigns, filters by status in the url and creates a draft", async () => {
    routes({
      "GET /v1/admin/campaigns": () => ok({ items: [campaign()], nextCursor: null }),
      "POST /v1/admin/campaigns": () => ok(campaign({ id: "cm9" }), 201),
    });
    renderWithClient(<CampaignsList />);
    expect(await screen.findByRole("link", { name: "Spring sale" })).toHaveAttribute("href", "/admin/campaigns/cm1");
    await userEvent.selectOptions(screen.getByLabelText("Status"), "SENT");
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(push).toHaveBeenCalledWith("/admin/campaigns?status=SENT");

    await userEvent.click(screen.getByRole("button", { name: "New campaign" }));
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Create draft" })).toBeDisabled();
    await userEvent.type(dialog.getByLabelText(/^Name/), "Launch");
    await userEvent.type(dialog.getByLabelText(/^Subject/), "We launched");
    await userEvent.type(dialog.getByLabelText(/^Message/), "Hi");
    await userEvent.type(dialog.getByLabelText(/^Interests/), "design, music");
    await userEvent.click(dialog.getByRole("button", { name: "Create draft" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/campaigns", { body: { name: "Launch", subject: "We launched", bodyMarkdown: "Hi", segment: { interests: ["design", "music"] } } }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/admin/campaigns/cm9"));
  });

  it("shows the API's validation under a field", async () => {
    routes({
      "GET /v1/admin/campaigns": () => ok({ items: [], nextCursor: null }),
      "POST /v1/admin/campaigns": () => fail(400, "VALIDATION_FAILED", { fields: { subject: ["must be plain text on one line"] } }),
    });
    renderWithClient(<CampaignsList />);
    await userEvent.click(await screen.findByRole("button", { name: "New campaign" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText(/^Name/), "Launch");
    await userEvent.type(dialog.getByLabelText(/^Subject/), "We launched");
    await userEvent.type(dialog.getByLabelText(/^Message/), "Hi");
    await userEvent.click(dialog.getByRole("button", { name: "Create draft" }));
    expect(await dialog.findByText("must be plain text on one line")).toBeInTheDocument();
  });

  it("has no New campaign button without campaign.manage", async () => {
    permissions = [];
    routes({ "GET /v1/admin/campaigns": () => ok({ items: [], nextCursor: null }) });
    renderWithClient(<CampaignsList />);
    await screen.findByText("No campaigns yet");
    expect(screen.queryByRole("button", { name: "New campaign" })).not.toBeInTheDocument();
  });
});

describe("approval", () => {
  it("the author sees no Approve", async () => {
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await screen.findByRole("heading", { name: "Spring sale" });
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send" })).toBeInTheDocument();
  });

  it("the last editor sees no Approve either", async () => {
    current = campaign({ createdById: "admin-b", lastEditedById: "admin-a" });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await screen.findByRole("heading", { name: "Spring sale" });
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("a second admin approves, once, and the page shows the API's state", async () => {
    myId = "admin-b";
    routes({
      "POST /v1/admin/campaigns/{id}/approve": () => {
        current = campaign({ approvedById: "admin-b", approvedAt: "2026-01-02T00:00:00.000Z" });
        return ok(current);
      },
    });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve" }));
    expect(api.POST).not.toHaveBeenCalled();
    await userEvent.dblClick(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/campaigns/{id}/approve", { params: { path: { id: "cm1" } } }));
    expect(api.POST).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Approved by admin-b/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
  });

  it("a refused approval keeps the dialog and shows the API's sentence", async () => {
    myId = "admin-b";
    routes({ "POST /v1/admin/campaigns/{id}/approve": () => fail(409, "CAMPAIGN_SELF_APPROVAL", null, "You wrote this campaign; another admin must approve it") });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Approve" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You wrote this campaign; another admin must approve it");
  });
});

describe("preview", () => {
  it("shows the API's HTML in a sandboxed iframe with no permissions, never in the page", async () => {
    const html = "<html><body><h1>Big news</h1><script>window.parent.document.title='x'</script></body></html>";
    routes({ "POST /v1/admin/campaigns/{id}/preview": () => ok({ audience: 42, requiresApproval: false, subject: "Big news", html }) });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Preview" }));
    const frame = (await screen.findByTitle("Email preview")) as HTMLIFrameElement;
    expect(frame.tagName).toBe("IFRAME");
    expect(frame.getAttribute("sandbox")).toBe("");
    expect(frame.getAttribute("srcdoc")).toBe(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">${html}`);
    expect(document.querySelector("h1")?.textContent).not.toBe("Big news"); // not injected into this document
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText("Reaches 42 active members right now.")).toBeInTheDocument();
  });

  it("says when a second admin is needed", async () => {
    routes({ "POST /v1/admin/campaigns/{id}/preview": () => ok({ audience: 12000, requiresApproval: true, subject: "s", html: "<p>x</p>" }) });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Preview" }));
    expect(await screen.findByText(/another admin must approve it/)).toBeInTheDocument();
  });
});

describe("test send", () => {
  it("shows the API's result", async () => {
    routes({ "POST /v1/admin/campaigns/{id}/test-send": () => ok({ sent: true }) });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Send test to me" }));
    expect(await screen.findByText("Test sent to your own address.")).toBeInTheDocument();
  });

  it("shows the API's error", async () => {
    routes({ "POST /v1/admin/campaigns/{id}/test-send": () => fail(409, "MAIL_NOT_SENT", null, "No address on file") });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Send test to me" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No address on file");
  });
});

describe("send, pause, resume, cancel follow the API's state", () => {
  it("sends after a confirm (with a schedule if given) and the buttons change with the new status", async () => {
    routes({
      "POST /v1/admin/campaigns/{id}/send": () => {
        current = campaign({ status: "SCHEDULED", scheduledAt: "2026-01-05T00:00:00.000Z" });
        return ok(current);
      },
    });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Send" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/campaigns/{id}/send", { params: { path: { id: "cm1" } }, body: {} }));
    expect(await screen.findByText("Scheduled", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel campaign" })).toBeInTheDocument();
  });

  it("reads the Send at time as IST, not the browser's zone", async () => {
    routes({ "POST /v1/admin/campaigns/{id}/send": () => ok(campaign({ status: "SCHEDULED" })) });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Send" }));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText(/Send at/), { target: { value: "2026-11-14T18:00" } });
    await userEvent.click(dialog.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/campaigns/{id}/send", { params: { path: { id: "cm1" } }, body: { scheduledAt: "2026-11-14T12:30:00.000Z" } }));
  });

  it("shows the API's refusal when a big send has no second admin yet", async () => {
    routes({ "POST /v1/admin/campaigns/{id}/send": () => fail(409, "CAMPAIGN_APPROVAL_REQUIRED", null, "This audience needs another admin's approval first") });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Send" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Send" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("This audience needs another admin's approval first");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("a sending campaign offers Pause, a paused one Resume, and each moves to the state the API returns", async () => {
    current = campaign({ status: "SENDING", audienceSize: 20 });
    routes({
      "POST /v1/admin/campaigns/{id}/pause": () => ((current = campaign({ status: "PAUSED", audienceSize: 20 })), ok(current)),
      "POST /v1/admin/campaigns/{id}/resume": () => ((current = campaign({ status: "SENDING", audienceSize: 20 })), ok(current)),
    });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
    await userEvent.click(await screen.findByRole("button", { name: "Pause" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Pause" }));
    await userEvent.click(await screen.findByRole("button", { name: "Resume" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Resume" }));
    expect(await screen.findByRole("button", { name: "Pause" })).toBeInTheDocument();
    expect(api.POST).toHaveBeenCalledWith("/v1/admin/campaigns/{id}/pause", { params: { path: { id: "cm1" } } });
    expect(api.POST).toHaveBeenCalledWith("/v1/admin/campaigns/{id}/resume", { params: { path: { id: "cm1" } } });
  });

  it("cancels after a confirm and offers nothing more once cancelled", async () => {
    current = campaign({ status: "PAUSED" });
    routes({ "POST /v1/admin/campaigns/{id}/cancel": () => ((current = campaign({ status: "CANCELLED" })), ok(current)) });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Cancel campaign" }));
    expect(api.POST).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel campaign" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Cancel campaign" })).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: "Resume" })).not.toBeInTheDocument();
  });

  it("a finished campaign has no actions", async () => {
    current = campaign({ status: "SENT" });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await screen.findByRole("heading", { name: "Spring sale" });
    for (const name of ["Edit", "Send", "Pause", "Resume", "Cancel campaign", "Approve"]) expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
  });
});

describe("editing", () => {
  it("clears the preview after a saved edit, so it is never the old subject or audience", async () => {
    routes({
      "POST /v1/admin/campaigns/{id}/preview": () => ok({ audience: 42, requiresApproval: false, subject: "Big news", html: "<p>x</p>" }),
      "PATCH /v1/admin/campaigns/{id}": () => ((current = campaign({ subject: "Bigger news", updatedAt: "2026-01-02T00:00:00.000Z" })), ok(current)),
    });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Preview" }));
    expect(await screen.findByTitle("Email preview")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Edit" }));
    const subject = screen.getByLabelText(/^Subject/);
    await userEvent.clear(subject);
    await userEvent.type(subject, "Bigger news");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(screen.queryByTitle("Email preview")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Preview" })).toBeInTheDocument();
  });

  it("edits a draft, sending only what changed, and warns that approval is withdrawn", async () => {
    current = campaign({ approvedById: "admin-b", approvedAt: "2026-01-02T00:00:00.000Z" });
    routes({ "PATCH /v1/admin/campaigns/{id}": () => ok(campaign({ subject: "Bigger news", lastEditedById: "admin-a" })) });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByText(/Saving a change withdraws the approval/)).toBeInTheDocument();
    const subject = screen.getByLabelText(/^Subject/);
    await userEvent.clear(subject);
    await userEvent.type(subject, "Bigger news");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/admin/campaigns/{id}", { params: { path: { id: "cm1" } }, body: { subject: "Bigger news" } }));
  });

  it("is not offered once the API has moved the campaign past draft", async () => {
    current = campaign({ status: "SCHEDULED" });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    await screen.findByRole("heading", { name: "Spring sale" });
    expect(screen.queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
  });

  it("shows no access for a 403", async () => {
    routes({ "GET /v1/admin/campaigns/{id}": () => fail(403, "FORBIDDEN") });
    renderWithClient(<CampaignDetail campaignId="cm1" />);
    expect(await screen.findByText("You don't have access")).toBeInTheDocument();
  });
});
