import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions: ["settings.manage", "flags.manage"] } }) }));

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { FlagsManager, rulesOf } from "./flags-manager";
import { SettingsForm } from "./settings-form";

const setting = (key: string, value: unknown, def: unknown = value, updatedAt: string | null = null) => ({ key, value, default: def, updatedAt });
let settings: ReturnType<typeof setting>[] = [];
let flags: { key: string; enabled: boolean; rules: unknown; updatedAt: string }[] = [];

function routes(extra: Record<string, Handler> = {}) {
  wire(api, { "GET /v1/admin/settings": () => ok({ items: settings }), "GET /v1/admin/flags": () => ok({ items: flags }), ...extra });
}

beforeEach(() => {
  settings = [setting("gst_bps", 1800), setting("min_payout_paise", 50000, 50000, "2026-11-01T00:00:00.000Z"), setting("platform_legal_name", "Skiller"), setting("marketing_opt_in_required", true)];
  flags = [{ key: "new_player", enabled: true, rules: { allowUserIds: ["u1", "u2"], percent: 25 }, updatedAt: "2026-11-02T00:00:00.000Z" }];
  routes();
});

describe("settings", () => {
  it("builds the form from each setting's type, with money shown as rupees beside the paise number", async () => {
    renderWithClient(<SettingsForm />);
    expect(await screen.findByLabelText(/Gst bps/)).toHaveValue("1800");
    expect(screen.getByLabelText(/Platform legal name/)).toHaveValue("Skiller");
    expect(screen.getByLabelText(/Marketing opt in required/)).toBeChecked();
    expect(screen.getByLabelText(/Min payout paise/)).toHaveValue("50000");
    expect(screen.getByText("₹500")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Review changes" })).toBeDisabled();
  });

  it("payout_method is a choice between Manual and RazorpayX with a short explanation, saved as the API value", async () => {
    settings = [setting("payout_method", "MANUAL")];
    routes({ "PUT /v1/admin/settings": ({ body }) => ok(body) });
    renderWithClient(<SettingsForm />);
    const select = await screen.findByLabelText(/Payout method/);
    expect(select).toHaveValue("MANUAL");
    expect(screen.getByText(/finance transfers each approved payout by hand/i)).toBeInTheDocument();
    await userEvent.selectOptions(select, "RAZORPAYX");
    await userEvent.click(screen.getByRole("button", { name: "Review 1 change" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledWith("/v1/admin/settings", { body: { key: "payout_method", value: "RAZORPAYX" } }));
  });

  it("explains why RazorpayX cannot be switched on while it is not configured", async () => {
    settings = [setting("payout_method", "MANUAL")];
    routes({ "PUT /v1/admin/settings": () => fail(409, "PAYOUT_METHOD_NOT_CONFIGURED") });
    renderWithClient(<SettingsForm />);
    await userEvent.selectOptions(await screen.findByLabelText(/Payout method/), "RAZORPAYX");
    await userEvent.click(screen.getByRole("button", { name: "Review 1 change" }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Save settings" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("RazorpayX is not set up on the server yet");
  });

  it("renders a setting of an unknown type read-only, with no input and no save", async () => {
    settings = [setting("mystery", { a: 1 }, { a: 1 }), setting("gst_bps", 1800)];
    routes();
    renderWithClient(<SettingsForm />);
    expect(await screen.findByText(/read only/i)).toBeInTheDocument();
    expect(screen.getAllByText('{"a":1}', { exact: false }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("textbox")).toHaveLength(1); // only gst_bps
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });

  it("shows a before and after list, then saves each changed setting once with its typed value", async () => {
    routes({ "PUT /v1/admin/settings": ({ body }) => ok({ key: (body as { key: string }).key, value: (body as { value: unknown }).value }) });
    renderWithClient(<SettingsForm />);
    const gst = await screen.findByLabelText(/Gst bps/);
    await userEvent.clear(gst);
    await userEvent.type(gst, "1200");
    await userEvent.click(screen.getByLabelText(/Marketing opt in required/));
    await userEvent.click(screen.getByRole("button", { name: "Review 2 changes" }));
    const dialog = within(screen.getByRole("dialog"));
    const first = dialog.getAllByRole("listitem")[0];
    expect(first).toHaveTextContent("gst_bps: 1800");
    expect(first).toHaveTextContent("1200");
    expect(api.PUT).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Save settings" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(2));
    expect(api.PUT).toHaveBeenCalledWith("/v1/admin/settings", { body: { key: "gst_bps", value: 1200 } });
    expect(api.PUT).toHaveBeenCalledWith("/v1/admin/settings", { body: { key: "marketing_opt_in_required", value: false } });
    expect(await screen.findByText("Saved 2 settings.")).toBeInTheDocument();
  });

  it("blocks a number box that holds no number", async () => {
    renderWithClient(<SettingsForm />);
    const gst = await screen.findByLabelText(/Gst bps/);
    await userEvent.clear(gst);
    await userEvent.type(gst, "abc");
    expect(screen.getByText("Enter a number.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Review/ })).toBeDisabled();
  });

  it("shows the API's refusal in the dialog and reports what was saved", async () => {
    routes({
      "PUT /v1/admin/settings": ({ body }) => ((body as { key: string }).key === "gst_bps" ? ok({ key: "gst_bps", value: 1200 }) : fail(400, "SETTING_INVALID", null, "A GSTIN has 15 characters")),
    });
    renderWithClient(<SettingsForm />);
    const gst = await screen.findByLabelText(/Gst bps/);
    await userEvent.clear(gst);
    await userEvent.type(gst, "1200");
    const name = screen.getByLabelText(/Platform legal name/);
    await userEvent.clear(name);
    await userEvent.type(name, "Skiller Pvt");
    await userEvent.click(screen.getByRole("button", { name: "Review 2 changes" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save settings" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("A GSTIN has 15 characters");
    expect(screen.getByRole("status", { hidden: true })).toHaveTextContent("Saved 1 of 2");
  });

  it("offers Use default", async () => {
    settings = [setting("gst_bps", 900, 1800)];
    routes();
    renderWithClient(<SettingsForm />);
    await userEvent.click(await screen.findByRole("button", { name: "Use default" }));
    expect(screen.getByLabelText(/Gst bps/)).toHaveValue("1800");
    expect(screen.getByRole("button", { name: "Review 1 change" })).toBeInTheDocument();
  });

  it("shows no access for a 403", async () => {
    routes({ "GET /v1/admin/settings": () => fail(403, "FORBIDDEN") });
    renderWithClient(<SettingsForm />);
    expect(await screen.findByText("You don't have access")).toBeInTheDocument();
  });
});

describe("flags", () => {
  it("rulesOf builds the whole rules object, or null, or says what is wrong", () => {
    expect(rulesOf({ percent: "", ids: "" })).toBeNull();
    expect(rulesOf({ percent: "0", ids: "" })).toEqual({ percent: 0 });
    expect(rulesOf({ percent: "", ids: "a, b\nb\n c" })).toEqual({ allowUserIds: ["a", "b", "c"] });
    expect(rulesOf({ percent: "40", ids: "a" })).toEqual({ allowUserIds: ["a"], percent: 40 });
    expect(rulesOf({ percent: "101", ids: "" })).toMatch(/0 to 100/);
    expect(rulesOf({ percent: "1.5", ids: "" })).toMatch(/0 to 100/);
    expect(typeof rulesOf({ percent: "", ids: "x".repeat(101) })).toBe("string");
  });

  it("changing only Enabled still sends the flag whole, with its existing rules", async () => {
    routes({ "PUT /v1/admin/flags": ({ body }) => ok({ ...(body as object), updatedAt: "2026-11-03T00:00:00.000Z" }) });
    renderWithClient(<FlagsManager />);
    const review = await screen.findByRole("button", { name: "Review changes to new_player" });
    expect(review).toBeDisabled();
    await userEvent.click(within(screen.getByRole("listitem")).getByLabelText("Enabled"));
    await userEvent.click(review);
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("Before")).toBeInTheDocument();
    expect(api.PUT).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "Save flag" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(1));
    expect(api.PUT).toHaveBeenCalledWith("/v1/admin/flags", { body: { key: "new_player", enabled: false, rules: { allowUserIds: ["u1", "u2"], percent: 25 } } });
  });

  it("clearing every rule sends rules: null", async () => {
    routes({ "PUT /v1/admin/flags": ({ body }) => ok({ ...(body as object), updatedAt: "x" }) });
    renderWithClient(<FlagsManager />);
    await screen.findByRole("button", { name: "Review changes to new_player" });
    const card = within(screen.getByRole("listitem"));
    await userEvent.clear(card.getByLabelText(/Percent of members/));
    await userEvent.clear(card.getByLabelText(/Always on for these user ids/));
    await userEvent.click(screen.getByRole("button", { name: "Review changes to new_player" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save flag" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledWith("/v1/admin/flags", { body: { key: "new_player", enabled: true, rules: null } }));
  });

  it("creates a flag with a valid key", async () => {
    routes({ "PUT /v1/admin/flags": ({ body }) => ok({ ...(body as object), rules: null, updatedAt: "x" }) });
    renderWithClient(<FlagsManager />);
    const create = await screen.findByRole("button", { name: "Review new flag" });
    expect(create).toBeDisabled();
    const section = within(screen.getByRole("region", { name: "New flag" }));
    await userEvent.type(section.getByLabelText("Key"), "Bad-Key");
    expect(create).toBeDisabled();
    await userEvent.clear(section.getByLabelText("Key"));
    await userEvent.type(section.getByLabelText("Key"), "beta_search");
    await userEvent.click(section.getByLabelText("Enabled"));
    await userEvent.click(create);
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save flag" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledWith("/v1/admin/flags", { body: { key: "beta_search", enabled: true, rules: null } }));
  });

  it("keeps the dialog open with the API's reason when the save fails", async () => {
    routes({ "PUT /v1/admin/flags": () => fail(400, "VALIDATION_FAILED", { fields: { percent: ["too big"] } }, "bad") });
    renderWithClient(<FlagsManager />);
    await screen.findByRole("button", { name: "Review changes to new_player" });
    await userEvent.click(within(screen.getByRole("listitem")).getByLabelText("Enabled"));
    await userEvent.click(screen.getByRole("button", { name: "Review changes to new_player" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Save flag" }));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });
});
