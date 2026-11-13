"use client";

import { useState } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminError, AdminPage, ConfirmDialog, FilterBar, PermissionGate, adminMessage, filterControl, useUrlFilters } from "@/features/admin-kit";
import { downloadCsv, useFunnel, useOverview, useRebuild, useSeries, type Range } from "./queries";
import { SeriesChart, formatValue } from "./series-chart";

const tile = "flex flex-col gap-1 rounded-xl border border-border p-4";
const DEFAULT_METRIC = "signups";

function Overview({ range, onMetric }: { range: Range; onMetric: (key: string) => void }) {
  const query = useOverview(range);
  if (query.isPending) return <Loading label="Loading overview" />;
  if (query.error || !query.data) return <AdminError error={query.error} onRetry={() => void query.refetch()} />;
  const o = query.data;
  if (o.metrics.length === 0) return <p className="text-sm text-muted-foreground">No numbers for this range yet.</p>;
  return (
    <section aria-label="Overview" className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold">Overview</h2>
      <p className="text-sm text-muted-foreground">
        {o.from} to {o.to} ({o.days} days){o.dataThrough ? `, data through ${o.dataThrough}` : ", nothing rolled up yet"}. Numbers come from the nightly rollup.
      </p>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {o.metrics.map((m) => (
          <li key={m.key} className={tile}>
            <span className="text-sm text-muted-foreground">{m.label}</span>
            <span className="font-display text-2xl font-black">{formatValue(m.value, m.unit)}</span>
            <span className="text-xs text-muted-foreground">
              {m.aggregation === "latest" ? `As of ${m.asOf ?? "—"}` : "Total for the range"}
              {m.approximate ? ", approximate" : ""}
            </span>
            <button type="button" className="w-fit text-xs text-link underline-offset-4 hover:underline" onClick={() => onMetric(m.key)} aria-label={`Chart ${m.label}`}>
              Chart it
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Series({ range, metric, onMetric }: { range: Range; metric: string; onMetric: (key: string) => void }) {
  const overview = useOverview(range);
  const series = useSeries(range, metric);
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState<unknown>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function exportCsv() {
    if (busy) return;
    setBusy(true);
    setExportError(null);
    setSaved(null);
    try {
      setSaved(await downloadCsv(range, metric));
    } catch (e) {
      setExportError(e);
    } finally {
      setBusy(false);
    }
  }

  const info = series.data?.keys.find((k) => k.key === metric);
  return (
    <section aria-label="Daily series" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="font-display text-lg font-bold">Day by day</h2>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="metric" className="text-sm font-medium">
              Metric
            </label>
            <select id="metric" className={filterControl} value={metric} onChange={(e) => onMetric(e.target.value)}>
              {(overview.data?.metrics ?? [{ key: metric, label: metric }]).map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          <Button variant="outline" onClick={() => void exportCsv()} disabled={busy}>
            {busy ? "Preparing" : "Export CSV"}
          </Button>
        </div>
      </div>
      {saved && (
        <p role="status" className="text-sm text-muted-foreground">
          Downloaded {saved}.
        </p>
      )}
      {exportError !== null && (
        <p role="alert" className="text-sm text-error">
          {adminMessage(exportError)}
        </p>
      )}
      {series.isPending ? (
        <Loading label="Loading series" />
      ) : series.error || !series.data ? (
        <AdminError error={series.error} onRetry={() => void series.refetch()} />
      ) : (
        <SeriesChart label={info?.label ?? metric} unit={info?.unit ?? "count"} points={series.data.points.map((p) => ({ day: p.day, value: p.values[metric] ?? 0 }))} />
      )}
    </section>
  );
}

function Funnel({ range }: { range: Range }) {
  const query = useFunnel(range);
  if (query.isPending) return <Loading label="Loading funnel" />;
  if (query.error || !query.data) return <AdminError error={query.error} onRetry={() => void query.refetch()} />;
  const f = query.data;
  const top = Math.max(1, ...f.stages.map((s) => s.count));
  return (
    <section aria-label="Funnel" className="flex flex-col gap-3">
      <h2 className="font-display text-lg font-bold">Funnel</h2>
      <p className="text-sm text-muted-foreground">{f.note}</p>
      {f.stages.length === 0 ? (
        <p className="text-sm text-muted-foreground">No stages for this range yet.</p>
      ) : (
        <ol className="flex flex-col gap-2">
          {f.stages.map((s) => (
            <li key={s.key} className="flex flex-col gap-1">
              <div className="flex justify-between gap-2 text-sm">
                <span>{s.label}</span>
                <span className="font-medium">{s.count}</span>
              </div>
              <div className="h-2 rounded-full bg-muted" aria-hidden="true">
                <div className="h-2 rounded-full bg-foreground" style={{ width: `${Math.round((s.count / top) * 100)}%` }} />
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function RebuildButton() {
  const rebuild = useRebuild();
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [queued, setQueued] = useState<string | null>(null);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        Rebuild numbers
      </Button>
      {queued && (
        <p role="status" className="basis-full text-sm text-muted-foreground">
          {queued}
        </p>
      )}
      {open && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setOpen(false)}
          title="Rebuild the rollup?"
          description={
            <div className="flex flex-col gap-3">
              <p>Recomputes the daily numbers for past days (up to 31, ending yesterday) in the background. A day run again is overwritten, never doubled.</p>
              <div className="flex flex-wrap gap-3">
                <label className="flex flex-col gap-1 text-sm font-medium">
                  From
                  <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  To
                  <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
                </label>
              </div>
            </div>
          }
          confirmLabel="Rebuild"
          onConfirm={async () => {
            const accepted = await rebuild.mutateAsync({ from, to });
            setQueued(`Rebuild queued for ${accepted.from} to ${accepted.to}. The numbers update when it finishes.`);
          }}
        />
      )}
    </>
  );
}

/** `/admin/analytics`: overview tiles, a daily series chart with a table and CSV export, and the funnel, for a range of IST days kept in the url. */
export function AnalyticsPage() {
  const url = useUrlFilters(["from", "to", "metric"] as const);
  const range = { from: url.values.from, to: url.values.to };
  const metric = url.values.metric || DEFAULT_METRIC;
  return (
    <AdminPage
      title="Analytics"
      description="How the platform is doing, from the nightly rollup. The range is in IST days."
      actions={
        <PermissionGate permission="analytics.view">
          <RebuildButton />
        </PermissionGate>
      }
    >
      <FilterBar label="Choose the range" url={url} fields={[{ name: "from", label: "From", kind: "date" }, { name: "to", label: "To", kind: "date" }]} />
      <Overview range={range} onMetric={(key) => url.set({ metric: key }, { keepCursor: true })} />
      <Series range={range} metric={metric} onMetric={(key) => url.set({ metric: key }, { keepCursor: true })} />
      <Funnel range={range} />
    </AdminPage>
  );
}
