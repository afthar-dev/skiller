"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AdminPage, ConfirmDialog, DataTable, PermissionGate, StatusChip, formatDateTime, humanize, useUrlFilters, type Column } from "@/features/admin-kit";
import { useClearFlag, usePayoutAccounts, type PayoutAccount } from "./queries";

const FLAGS = ["DUPLICATE_PAN", "NAME_MISMATCH"] as const;
const flagOf = (value: string | null) => FLAGS.find((f) => f === value);

/** `/admin/payout-accounts`: accounts sellers withdraw to, masked. A held account stays held until finance clears its flag. */
export function PayoutAccountsList() {
  const url = useUrlFilters(["flagged"] as const);
  const flaggedOnly = url.values.flagged === "true";
  const query = usePayoutAccounts(flaggedOnly ? { flagged: "true" } : {}, url.cursor);
  const clear = useClearFlag();
  const [target, setTarget] = useState<PayoutAccount | null>(null);

  const columns: Column<PayoutAccount>[] = [
    {
      id: "holder",
      header: "Holder",
      cell: (a) => (
        <div className="flex min-w-0 flex-col">
          <span className="font-medium">{a.holderName}</span>
          <span className="text-xs break-all text-muted-foreground">
            {a.ownerType} {a.ownerId}
          </span>
        </div>
      ),
    },
    {
      id: "account",
      header: "Account",
      cell: (a) => (a.type === "BANK" ? `Bank ${a.ifsc ?? ""} ••••${a.accountLast4 ?? ""}` : `UPI ${a.vpaMasked ?? ""}`),
    },
    { id: "pan", header: "PAN", cell: (a) => `••••${a.panLast4}` },
    { id: "status", header: "Status", cell: (a) => <StatusChip status={a.status} /> },
    {
      id: "flag",
      header: "Review",
      cell: (a) => (a.reviewFlag ? <StatusChip status="FLAGGED" label={humanize(a.reviewFlag)} /> : "—"),
    },
    { id: "added", header: "Added", cell: (a) => formatDateTime(a.createdAt) },
    {
      id: "actions",
      header: "Actions",
      cell: (a) => (
        <PermissionGate permission="payout.approve">
          {flagOf(a.reviewFlag) && (
            <Button size="sm" variant="outline" aria-label={`Clear flag on ${a.holderName}`} onClick={() => setTarget(a)}>
              Clear flag
            </Button>
          )}
        </PermissionGate>
      ),
    },
  ];

  const flag = target ? flagOf(target.reviewFlag) : undefined;
  return (
    <AdminPage title="Payout accounts" description="Bank and UPI accounts, masked. Clear a flag only after checking the account.">
      <div className="flex items-center gap-2">
        <Button size="sm" variant="outline" onClick={() => url.set({ flagged: flaggedOnly ? undefined : "true" })}>
          {flaggedOnly ? "Show all accounts" : "Show flagged only"}
        </Button>
        {flaggedOnly && <span className="text-sm text-muted-foreground">Only accounts held for review.</span>}
      </div>
      <DataTable label="Payout accounts" columns={columns} rowKey={(a) => a.id} query={query} cursor={url.cursor} onCursor={url.setCursor} empty={{ title: "No payout accounts" }} />
      {target && flag && (
        <ConfirmDialog
          open
          onOpenChange={(open) => !open && setTarget(null)}
          title={`Clear ${humanize(flag).toLowerCase()} on ${target.holderName}?`}
          description="Payouts to this account go through again."
          confirmLabel="Clear flag"
          reason={{ label: "Note", maxLength: 500 }}
          onConfirm={(note) => clear.mutateAsync({ id: target.id, flag, note: note || undefined })}
        />
      )}
    </AdminPage>
  );
}
