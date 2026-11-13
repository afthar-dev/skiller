"use client";

import Link from "next/link";
import { useState } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { AdminError, AdminPage, ConfirmDialog, DataTable, PermissionGate, StatusChip, filterControl, formatDateTime, oneOf, prettyJson, useUrlFilters, type Column } from "@/features/admin-kit";
import { formatPaise } from "@/lib/money/format";
import { FilterBar } from "./filter-bar";
import { PAYOUT_STATUSES, useDecidePayout, usePayout, usePayouts, type Payout } from "./queries";

type Action = "approve" | "reject" | "resolve";

/** Approve, reject or resolve one payout, each behind a confirm. Only the buttons the payout's state allows show; the API has the last word. */
function PayoutActions({ payout }: { payout: Payout }) {
  const decide = useDecidePayout();
  const [action, setAction] = useState<Action | null>(null);
  const [outcome, setOutcome] = useState<"PAID" | "RETURNED">("PAID");
  const amounts = `${formatPaise(payout.amountPaise)} gross, ${formatPaise(payout.tdsPaise)} TDS, ${formatPaise(payout.netPaise)} net`;
  return (
    <PermissionGate permission="payout.approve">
      <div className="flex flex-wrap gap-2">
        {payout.status === "REQUESTED" && (
          <>
            <Button size="sm" aria-label={`Approve payout ${payout.id}`} onClick={() => setAction("approve")}>
              Approve
            </Button>
            <Button size="sm" variant="outline" aria-label={`Reject payout ${payout.id}`} onClick={() => setAction("reject")}>
              Reject
            </Button>
          </>
        )}
        {payout.status === "MANUAL_REVIEW" && (
          <Button size="sm" aria-label={`Resolve payout ${payout.id}`} onClick={() => setAction("resolve")}>
            Resolve
          </Button>
        )}
      </div>
      {action === "approve" && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAction(null)}
          title={`Approve payout of ${formatPaise(payout.amountPaise)}?`}
          description={`${amounts}. It is sent to the seller's account by a background job.`}
          confirmLabel="Approve payout"
          onConfirm={() => decide.mutateAsync({ id: payout.id, decision: "approve" })}
        />
      )}
      {action === "reject" && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAction(null)}
          title={`Reject payout of ${formatPaise(payout.amountPaise)}?`}
          description="The locked funds go back to the seller's available balance."
          confirmLabel="Reject payout"
          destructive
          reason={{ label: "Reason", required: true, maxLength: 500 }}
          onConfirm={(note) => decide.mutateAsync({ id: payout.id, decision: "reject", note })}
        />
      )}
      {action === "resolve" && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setAction(null)}
          title="Resolve payout under review"
          description={
            <div className="flex flex-col gap-3">
              <p>{amounts}. It must be someone other than the approver.</p>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Outcome
                <select className={filterControl} value={outcome} onChange={(e) => setOutcome(e.target.value as "PAID" | "RETURNED")}>
                  <option value="PAID">Paid: the money reached the seller</option>
                  <option value="RETURNED">Returned: give the funds back to the seller</option>
                </select>
              </label>
            </div>
          }
          confirmLabel="Resolve payout"
          reason={{ label: "Note", required: true, maxLength: 500 }}
          onConfirm={(note) => decide.mutateAsync({ id: payout.id, decision: "resolve", outcome, note: note as string })}
        />
      )}
    </PermissionGate>
  );
}

const COLUMNS: Column<Payout>[] = [
  {
    id: "payout",
    header: "Payout",
    cell: (p) => (
      <Link href={`/admin/payouts/${p.id}`} className="font-medium break-all text-link underline-offset-4 hover:underline">
        {p.id}
      </Link>
    ),
  },
  { id: "owner", header: "Seller", cell: (p) => <span className="break-all">{p.ownerType} {p.ownerId}</span> },
  { id: "amount", header: "Amount", cell: (p) => <span className="font-medium">{formatPaise(p.amountPaise)}</span> },
  { id: "net", header: "Net after TDS", cell: (p) => formatPaise(p.netPaise) },
  { id: "status", header: "Status", cell: (p) => <StatusChip status={p.status} /> },
  { id: "asked", header: "Asked", cell: (p) => formatDateTime(p.createdAt) },
  { id: "actions", header: "Actions", cell: (p) => <PayoutActions payout={p} /> },
];

/** `/admin/payouts`: payout requests. The home tile links here with `?status=REQUESTED`. */
export function PayoutsList() {
  const url = useUrlFilters(["status", "ownerType", "ownerId", "from", "to"] as const);
  const filters = { ...url.values, status: oneOf(url.values.status, PAYOUT_STATUSES), ownerType: oneOf(url.values.ownerType, ["USER", "ORG"] as const) };
  const query = usePayouts(filters, url.cursor);
  return (
    <AdminPage title="Payouts" description="Money sellers asked to withdraw. Approval sends it; step-up is asked by the API when needed.">
      <FilterBar
        label="Filter payouts"
        url={url}
        fields={[
          { name: "status", label: "Status", kind: "select", options: PAYOUT_STATUSES },
          { name: "ownerType", label: "Owner type", kind: "select", options: ["USER", "ORG"] },
          { name: "ownerId", label: "Owner id", kind: "text" },
          { name: "from", label: "From", kind: "date" },
          { name: "to", label: "To", kind: "date" },
        ]}
      />
      <DataTable label="Payouts" columns={COLUMNS} rowKey={(p) => p.id} query={query} cursor={url.cursor} onCursor={url.setCursor} empty={{ title: "No payouts" }} filtered={url.active > 0} onClear={url.clear} />
    </AdminPage>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:gap-4">
      <dt className="w-44 shrink-0 text-sm text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-sm break-words">{children}</dd>
    </div>
  );
}

/** `/admin/payouts/[id]`: one payout with its amounts, timeline and destination (as text), and the decisions open to the member. */
export function PayoutDetail({ payoutId }: { payoutId: string }) {
  const query = usePayout(payoutId);
  if (query.isPending) return <Loading label="Loading payout" />;
  if (query.error || !query.data) return <AdminError error={query.error} onRetry={() => void query.refetch()} />;
  const p = query.data;
  return (
    <AdminPage title={`Payout ${p.id}`} description="One withdrawal request." actions={<PayoutActions payout={p} />}>
      <p>
        <Link href="/admin/payouts" className="text-sm text-link underline-offset-4 hover:underline">
          All payouts
        </Link>
      </p>
      <dl className="flex flex-col gap-3 rounded-xl border border-border p-4">
        <Row label="Status">
          <StatusChip status={p.status} />
        </Row>
        <Row label="Seller">
          {p.ownerType} {p.ownerId}
        </Row>
        <Row label="Mode">{p.mode}</Row>
        <Row label="Amount">{formatPaise(p.amountPaise)}</Row>
        <Row label="TDS">{formatPaise(p.tdsPaise)}</Row>
        <Row label="Net">{formatPaise(p.netPaise)}</Row>
        <Row label="UTR">{p.utr ?? "—"}</Row>
        {p.failureReason && <Row label="Failure">{p.failureReason}</Row>}
        <Row label="Asked by">{p.requestedBy}</Row>
        <Row label="Approved by">{p.approvedBy ?? "—"}</Row>
        <Row label="Asked">{formatDateTime(p.createdAt)}</Row>
        <Row label="Approved">{formatDateTime(p.approvedAt)}</Row>
        <Row label="Paid">{formatDateTime(p.paidAt)}</Row>
      </dl>
      {p.destination && (
        <section aria-label="Destination" className="flex flex-col gap-1">
          <h2 className="font-display text-lg font-bold">Destination</h2>
          <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap">{prettyJson(p.destination)}</pre>
        </section>
      )}
    </AdminPage>
  );
}
