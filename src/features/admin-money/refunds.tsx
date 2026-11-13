"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AdminPage, ConfirmDialog, DataTable, PermissionGate, StatusChip, formatDateTime, oneOf, useUrlFilters, type Column } from "@/features/admin-kit";
import { formatPaise } from "@/lib/money/format";
import { FilterBar } from "./filter-bar";
import { REFUND_STATUSES, useDecideRefund, useRefunds, type Refund } from "./queries";

type Pending = { refund: Refund; decision: "approve" | "reject" };

/** `/admin/refunds`: refund requests. Approving starts the money moving; rejecting needs a note the buyer is told. Step-up is asked by the API client. */
export function RefundsList() {
  const url = useUrlFilters(["status", "orderId", "from", "to"] as const);
  const filters = { ...url.values, status: oneOf(url.values.status, REFUND_STATUSES) };
  const query = useRefunds(filters, url.cursor);
  const decide = useDecideRefund();
  const [pending, setPending] = useState<Pending | null>(null);

  const columns: Column<Refund>[] = [
    { id: "refund", header: "Refund", cell: (r) => <span className="font-medium break-all">{r.id}</span> },
    { id: "order", header: "Order", cell: (r) => <span className="break-all">{r.orderId}</span> },
    { id: "amount", header: "Amount", cell: (r) => <span className="font-medium">{formatPaise(r.amountPaise)}</span> },
    { id: "status", header: "Status", cell: (r) => <StatusChip status={r.status} /> },
    {
      id: "reason",
      header: "Reason",
      cell: (r) => (
        <div className="flex max-w-xs flex-col gap-1">
          <span className="break-words">{r.reason}</span>
          {r.failureReason && <span className="text-xs text-error break-words">{r.failureReason}</span>}
        </div>
      ),
    },
    { id: "when", header: "Asked", cell: (r) => formatDateTime(r.createdAt) },
    {
      id: "actions",
      header: "Actions",
      cell: (r) => (
        <PermissionGate permission="billing.refund">
          <div className="flex gap-2">
            {(r.status === "REQUESTED" || r.status === "APPROVED") && (
              <Button size="sm" aria-label={`${r.status === "APPROVED" ? "Retry" : "Approve"} refund ${r.id}`} onClick={() => setPending({ refund: r, decision: "approve" })}>
                {r.status === "APPROVED" ? "Retry" : "Approve"}
              </Button>
            )}
            {r.status === "REQUESTED" && (
              <Button size="sm" variant="outline" aria-label={`Reject refund ${r.id}`} onClick={() => setPending({ refund: r, decision: "reject" })}>
                Reject
              </Button>
            )}
          </div>
        </PermissionGate>
      ),
    },
  ];

  return (
    <AdminPage title="Refunds" description="Requests to give money back to buyers. The list shows the API's state after every decision.">
      <FilterBar
        label="Filter refunds"
        url={url}
        fields={[
          { name: "status", label: "Status", kind: "select", options: REFUND_STATUSES },
          { name: "orderId", label: "Order id", kind: "text" },
          { name: "from", label: "From", kind: "date" },
          { name: "to", label: "To", kind: "date" },
        ]}
      />
      <DataTable label="Refunds" columns={columns} rowKey={(r) => r.id} query={query} cursor={url.cursor} onCursor={url.setCursor} empty={{ title: "No refund requests" }} filtered={url.active > 0} onClear={url.clear} />
      {pending && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setPending(null)}
          title={pending.decision === "approve" ? `Approve refund of ${formatPaise(pending.refund.amountPaise)}?` : `Reject refund of ${formatPaise(pending.refund.amountPaise)}?`}
          description={pending.decision === "approve" ? `Order ${pending.refund.orderId}. The refund goes to the buyer's payment method.` : `Order ${pending.refund.orderId}. The buyer is told.`}
          confirmLabel={pending.decision === "approve" ? "Approve refund" : "Reject refund"}
          destructive={pending.decision === "reject"}
          reason={pending.decision === "reject" ? { label: "Reason for the buyer", required: true, maxLength: 500 } : undefined}
          onConfirm={(note) => decide.mutateAsync({ id: pending.refund.id, decision: pending.decision, note })}
        />
      )}
    </AdminPage>
  );
}
