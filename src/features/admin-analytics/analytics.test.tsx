import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));

let permissions = ["analytics.view"];
vi.mock("@/features/auth", () => ({ useSession: () => ({ reload: vi.fn(), me: { permissions } }) }));

let url = "/admin/analytics";
const push = vi.fn((next: string) => {
  url = next;
});
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
  usePathname: () => url.split("?")[0],
  useSearchParams: () => new URLSearchParams(url.split("?")[1] ?? ""),
}));

import { fail, ok, renderWithClient, wire, type Handler } from "@/test/studio-support";
import { AnalyticsPage } from "./analytics-page";
import { downloadCsv, filenameOf } from "./queries";
import { SeriesChart } from "./series-chart";

const overview = {
  from: "2026-01-01",
  to: "2026-01-03",
  days: 3,
  dataThrough: "2026-01-03",
  metrics: [
    { key: "signups", label: "Sign-ups", group: "users", unit: "count", aggregation: "sum", approximate: false, value: 12, asOf: null },
    { key: "gmv_paise", label: "GMV", group: "sales", unit: "paise", aggregation: "sum", approximate: false, value: "98765432", asOf: null },
    { key: "mau", label: "Monthly active members", group: "users", unit: "count", aggregation: "latest", approximate: true, value: 40, asOf: "2026-01-03" },
  ],
};
const series = (key: string, unit = "count") => ({
  from: "2026-01-01",
  to: "2026-01-03",
  keys: [{ key, label: key === "signups" ? "Sign-ups" : "GMV", unit, approximate: false }],
  dataThrough: "2026-01-03",
  points: [
    { day: "2026-01-01", values: { [key]: unit === "paise" ? "100" : 3 } },
    { day: "2026-01-02", values: { [key]: unit === "paise" ? "250000" : 7 } },
    { day: "2026-01-03", values: { [key]: unit === "paise" ? "0" : 2 } },
  ],
});
const funnel = { from: "2026-01-01", to: "2026-01-03", dataThrough: "2026-01-03", note: "Counts for the range, not a cohort.", stages: [{ key: "signups", label: "Signed up", count: 12 }, { key: "creators", label: "Became a creator", count: 3 }] };

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/admin/analytics/overview": () => ok(overview),
    "GET /v1/admin/analytics/series": ({ params }) => ok(series(params?.query?.keys ?? "signups", params?.query?.keys === "gmv_paise" ? "paise" : "count")),
    "GET /v1/admin/analytics/funnel": () => ok(funnel),
    ...extra,
  });
}

beforeEach(() => {
  url = "/admin/analytics";
  permissions = ["analytics.view"];
  push.mockClear();
  routes();
});

describe("analytics", () => {
  it("shows overview tiles with the API's values, money in rupees from the paise string", async () => {
    renderWithClient(<AnalyticsPage />);
    expect(await screen.findByText("₹9,87,654.32")).toBeInTheDocument();
    expect(screen.getAllByText("12").length).toBeGreaterThan(0);
    expect(screen.getByText("As of 2026-01-03, approximate")).toBeInTheDocument();
  });

  it("sends the range from the url and writes a changed range back to it", async () => {
    url = "/admin/analytics?from=2026-01-01&to=2026-01-03&metric=gmv_paise";
    renderWithClient(<AnalyticsPage />);
    await screen.findByText("₹9,87,654.32");
    await waitFor(() => expect(api.GET).toHaveBeenCalledWith("/v1/admin/analytics/series", { params: { query: { keys: "gmv_paise", from: "2026-01-01", to: "2026-01-03" } } }));
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/analytics/funnel", { params: { query: { from: "2026-01-01", to: "2026-01-03" } } });
    const from = screen.getByLabelText("From");
    await userEvent.clear(from);
    await userEvent.type(from, "2026-01-02");
    await userEvent.click(screen.getByRole("button", { name: "Filter" }));
    expect(push).toHaveBeenCalledWith("/admin/analytics?from=2026-01-02&to=2026-01-03&metric=gmv_paise");
  });

  it("picking a metric goes in the url", async () => {
    renderWithClient(<AnalyticsPage />);
    await screen.findByText("₹9,87,654.32");
    await userEvent.selectOptions(await screen.findByLabelText("Metric"), "gmv_paise");
    expect(push).toHaveBeenCalledWith("/admin/analytics?metric=gmv_paise");
  });

  it("draws the chart with a text alternative and the same numbers in a table", async () => {
    renderWithClient(<AnalyticsPage />);
    const chart = await screen.findByRole("img", { name: "Sign-ups" });
    expect(chart).toHaveAccessibleDescription(/Highest 7 on 2026-01-02\. Latest 2\./);
    const table = screen.getByRole("table", { name: "Sign-ups by day", hidden: true });
    expect(within(table).getAllByRole("row", { hidden: true })).toHaveLength(4);
  });

  it("shows the funnel with its note", async () => {
    renderWithClient(<AnalyticsPage />);
    expect(await screen.findByText("Counts for the range, not a cohort.")).toBeInTheDocument();
    expect(screen.getByText("Became a creator")).toBeInTheDocument();
  });

  it("shows an empty state for a range with no numbers", async () => {
    routes({ "GET /v1/admin/analytics/overview": () => ok({ ...overview, metrics: [], dataThrough: null }), "GET /v1/admin/analytics/series": () => ok({ ...series("signups"), points: [] }), "GET /v1/admin/analytics/funnel": () => ok({ ...funnel, stages: [] }) });
    renderWithClient(<AnalyticsPage />);
    expect(await screen.findByText("No numbers for this range yet.")).toBeInTheDocument();
    expect(await screen.findByText("No days in this range.")).toBeInTheDocument();
    expect(await screen.findByText("No stages for this range yet.")).toBeInTheDocument();
  });

  it("shows the API's error with a retry, and no access for a 403", async () => {
    routes({ "GET /v1/admin/analytics/overview": () => fail(500, "INTERNAL") });
    renderWithClient(<AnalyticsPage />);
    expect((await screen.findAllByRole("button", { name: /try again|retry/i })).length).toBeGreaterThan(0);
  });

  it("shows no access for a 403", async () => {
    routes({ "GET /v1/admin/analytics/overview": () => fail(403, "FORBIDDEN"), "GET /v1/admin/analytics/series": () => fail(403, "FORBIDDEN"), "GET /v1/admin/analytics/funnel": () => fail(403, "FORBIDDEN") });
    renderWithClient(<AnalyticsPage />);
    expect((await screen.findAllByText("You don't have access")).length).toBeGreaterThan(0);
  });
});

describe("rebuild", () => {
  it("asks first, then queues once and says so", async () => {
    routes({ "POST /v1/admin/analytics/rebuild": () => ok({ jobId: "j1", from: "2026-01-01", to: "2026-01-02" }, 202) });
    renderWithClient(<AnalyticsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Rebuild numbers" }));
    expect(api.POST).not.toHaveBeenCalled();
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.type(dialog.getByLabelText("From"), "2026-01-01");
    await userEvent.type(dialog.getByLabelText("To"), "2026-01-02");
    await userEvent.dblClick(dialog.getByRole("button", { name: "Rebuild" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/admin/analytics/rebuild", { body: { from: "2026-01-01", to: "2026-01-02" } }));
    expect(api.POST).toHaveBeenCalledTimes(1);
    expect(await screen.findByText(/Rebuild queued for 2026-01-01 to 2026-01-02/)).toBeInTheDocument();
  });

  it("keeps the dialog and shows the API's sentence when the range is refused", async () => {
    routes({ "POST /v1/admin/analytics/rebuild": () => fail(400, "ANALYTICS_RANGE_INVALID", null, "Rebuild past days only, 31 at most") });
    renderWithClient(<AnalyticsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Rebuild numbers" }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Rebuild" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Rebuild past days only, 31 at most");
  });
});

describe("export", () => {
  let created: Blob[];
  let clicked: { download: string; href: string }[];
  beforeEach(() => {
    created = [];
    clicked = [];
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (b: Blob) => (created.push(b), "blob:csv"), revokeObjectURL: vi.fn() }));
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push({ download: this.download, href: this.href });
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("downloads the API's file under the API's file name, untouched", async () => {
    const csv = new Blob(["day,signups\r\n2026-01-01,3\r\n"], { type: "text/csv" });
    routes({
      "GET /v1/admin/analytics/export": () => ({ data: csv, response: new Response(null, { status: 200, headers: { "Content-Disposition": 'attachment; filename="skiller-analytics-2026-01-01_2026-01-03.csv"' } }) }),
    });
    url = "/admin/analytics?from=2026-01-01&to=2026-01-03";
    renderWithClient(<AnalyticsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    await waitFor(() => expect(clicked).toHaveLength(1));
    expect(clicked[0].download).toBe("skiller-analytics-2026-01-01_2026-01-03.csv");
    expect(created[0]).toBe(csv);
    expect(api.GET).toHaveBeenCalledWith("/v1/admin/analytics/export", { params: { query: { keys: "signups", from: "2026-01-01", to: "2026-01-03" } }, parseAs: "blob" });
    expect(await screen.findByText("Downloaded skiller-analytics-2026-01-01_2026-01-03.csv.")).toBeInTheDocument();
  });

  it("reads the file name safely: filename* is decoded, a stray % does not throw, and the object url is released later", async () => {
    const h = (v: string) => new Response(null, { headers: { "Content-Disposition": v } });
    expect(filenameOf(h(`attachment; filename="plain.csv"; filename*=UTF-8''r%C3%A9sum%C3%A9.csv`))).toBe("résumé.csv");
    expect(filenameOf(h('attachment; filename="100%.csv"'))).toBe("100%.csv");
    expect(filenameOf(h("attachment"))).toBe("skiller-analytics.csv");
    vi.useFakeTimers();
    try {
      const revoke = vi.fn();
      vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:x", revokeObjectURL: revoke }));
      routes({ "GET /v1/admin/analytics/export": () => ({ data: new Blob(["a"]), response: new Response(null, { status: 200, headers: { "Content-Disposition": 'attachment; filename="a.csv"' } }) }) });
      await downloadCsv({ from: "2026-01-01", to: "2026-01-03" }, "signups");
      expect(revoke).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(revoke).toHaveBeenCalledWith("blob:x");
    } finally {
      vi.useRealTimers();
    }
  });

  it("shows the API's error and downloads nothing when the export fails", async () => {
    routes({ "GET /v1/admin/analytics/export": () => ({ error: JSON.stringify({ error: { code: "ANALYTICS_UNKNOWN_METRIC", message: "Unknown metric", details: null } }), response: new Response(null, { status: 400 }) }) });
    renderWithClient(<AnalyticsPage />);
    await userEvent.click(await screen.findByRole("button", { name: "Export CSV" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Unknown metric");
    expect(clicked).toHaveLength(0);
  });
});

describe("series chart", () => {
  it("has a text alternative with the range, the peak and the latest value, money from the paise strings", () => {
    render(<SeriesChart label="GMV" unit="paise" points={[{ day: "2026-01-01", value: "100" }, { day: "2026-01-02", value: "250000" }]} />);
    expect(screen.getByRole("img", { name: "GMV" })).toHaveAccessibleDescription("GMV, 2026-01-01 to 2026-01-02. Highest ₹2,500 on 2026-01-02. Latest ₹2,500.");
  });

  it("copes with a single day and all zeros", () => {
    render(<SeriesChart label="Sign-ups" unit="count" points={[{ day: "2026-01-01", value: 0 }]} />);
    expect(screen.getByRole("img", { name: "Sign-ups" })).toBeInTheDocument();
  });
});
