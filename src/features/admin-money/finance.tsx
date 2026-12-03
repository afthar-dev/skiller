"use client";

import { useState } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminError, AdminPage, ConfirmDialog, DataTable, PermissionGate, StatusChip, formatDateTime, prettyJson, useUrlFilters, type Column , FilterBar } from "@/features/admin-kit";
import { formatPaise } from "@/lib/money/format";
import { useFinanceSummary, useReconciliation, useRunReconciliation, type FinanceSummary, type ReconciliationRun } from "./queries";

const tile = "flex flex-col gap-1 rounded-xl border border-border p-4";

function Tile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <li className={tile}>
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="font-display text-2xl font-black">{value}</span>
      {note && <span className="text-xs text-muted-foreground">{note}</span>}
    </li>
  );
}

function Summary({ range }: { range: { from: string; to: string } }) {
  const query = useFinanceSummary(range);
  if (query.isPending) return <Loading label="Loading summary" />;
  if (query.error || !query.data) return <AdminError error={query.error} onRetry={() => void query.refetch()} />;
  const s: FinanceSummary = query.data;
  return (
    <section aria-label="Summary" className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {s.from} to {s.to}. Every amount is the ledger&apos;s, as the API reports it.
      </p>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        <Tile label="Gross sales" value={formatPaise(s.gmvPaise)} note={`${s.orderCount} orders`} />
        <Tile label="Platform revenue" value={formatPaise(s.platformRevenuePaise)} />
        <Tile label="Tax payable" value={formatPaise(s.taxPayablePaise)} />
        <Tile label="Refunds processed" value={formatPaise(s.refundsProcessedPaise)} note={`${s.refundCount} refunds`} />
        <Tile label="Payouts paid" value={formatPaise(s.payoutsPaidPaise)} note={`${s.payoutsPaidCount} payouts`} />
        <Tile label="Payouts pending" value={formatPaise(s.payoutsPendingPaise)} note={`${s.payoutsPendingCount} payouts`} />
        <Tile label="Awaiting bank transfer" value={formatPaise(s.payoutsAwaitingTransferPaise)} note={`${s.payoutsAwaitingTransferCount} manual payouts`} />
        <Tile label="Paid subscribers" value={String(s.activePaidSubscribers)} />
      </ul>
    </section>
  );
}

const COLUMNS: Column<ReconciliationRun>[] = [
  { id: "date", header: "Day", cell: (r) => <span className="font-medium">{r.date}</span> },
  { id: "status", header: "Result", cell: (r) => <StatusChip status={r.status} tone={r.status === "OK" ? "good" : "bad"} /> },
  { id: "when", header: "Ran", cell: (r) => formatDateTime(r.finishedAt ?? r.startedAt) },
  {
    id: "details",
    header: "Details",
    cell: (r) => (
      <details>
        <summary className="cursor-pointer text-sm text-link underline-offset-4 hover:underline">Show</summary>
        <pre className="mt-2 max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">{prettyJson(r.details)}</pre>
      </details>
    ),
  },
];

function ReconciliationRuns() {
  const url = useUrlFilters([] as const);
  const query = useReconciliation(url.cursor);
  const run = useRunReconciliation();
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(() => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }));
  return (
    <section aria-label="Reconciliation" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-bold">Reconciliation</h2>
        <PermissionGate permission="finance.reconcile">
          <Button variant="outline" onClick={() => setOpen(true)}>
            Run reconciliation
          </Button>
        </PermissionGate>
      </div>
      <DataTable label="Reconciliation runs" columns={COLUMNS} rowKey={(r) => r.id} query={query} cursor={url.cursor} onCursor={url.setCursor} empty={{ title: "No runs yet", hint: "The nightly job records one a day." }} />
      {open && (
        <ConfirmDialog
          open
          onOpenChange={(o) => !o && setOpen(false)}
          title="Run reconciliation now?"
          description={
            <div className="flex flex-col gap-3">
              <p>Checks one IST day against the ledger, as the 02:00 job does. Running a day again updates its run.</p>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Day
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="w-44" />
              </label>
            </div>
          }
          confirmLabel="Run reconciliation"
          onConfirm={() => run.mutateAsync(date)}
        />
      )}
    </section>
  );
}

/** `/admin/finance`: the money summary for a range of IST days (default the last 30) and the nightly reconciliation runs. */
export function FinancePage() {
  const url = useUrlFilters(["from", "to"] as const);
  return (
    <AdminPage title="Finance" description="Sales, revenue, tax, refunds and payouts, and whether the books match Razorpay.">
      <FilterBar label="Choose the range" url={url} fields={[{ name: "from", label: "From", kind: "date" }, { name: "to", label: "To", kind: "date" }]} />
      <Summary range={{ from: url.values.from, to: url.values.to }} />
      <ReconciliationRuns />
    </AdminPage>
  );
}
