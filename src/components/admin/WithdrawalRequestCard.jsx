import { useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Landmark,
  Loader2,
  Mail,
  Wallet,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";

import { useAdminStore } from "../../store/adminStore";
import { WITHDRAWAL_TONE } from "../../store/walletStore";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "../ui/alert-dialog";

export const money = (value) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const when = (value) => {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleString("en-IN");
};

const titleise = (value) =>
  String(value || "")
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());

const isOpen = (status) => status === "pending" || status === "processing";

export default function WithdrawalRequestCard({ item }) {
  const actionId = useAdminStore((state) => state.actionId);
  const approveWithdrawal = useAdminStore((state) => state.approveWithdrawal);
  const rejectWithdrawal = useAdminStore((state) => state.rejectWithdrawal);

  const [reference, setReference] = useState("");
  const [remarks, setRemarks] = useState("");
  const [reason, setReason] = useState("");
  // "approve" | "reject" | null: which confirmation dialog is showing.
  const [confirming, setConfirming] = useState(null);

  const id = item.id;
  const status = item.status || "pending";
  const busy = actionId === id;
  const locked = Boolean(actionId);

  const askApprove = () => {
    if (!reference.trim()) {
      toast.error("Enter the bank or UPI transaction reference first.");
      return;
    }
    setConfirming("approve");
  };

  const askReject = () => {
    if (!reason.trim()) {
      toast.error("Enter a rejection reason for the creator first.");
      return;
    }
    setConfirming("reject");
  };

  const confirm = async () => {
    const action = confirming;
    setConfirming(null);
    try {
      if (action === "approve") {
        await approveWithdrawal(id, { reference, remarks });
        toast.success("Withdrawal marked as paid.");
      } else {
        await rejectWithdrawal(id, reason);
        toast.success("Request rejected. Funds went back to the creator.");
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <article
      className="rounded-xl border border-border p-4 md:p-5"
      data-testid={`admin-withdrawal-${id}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <p className="font-display text-2xl font-bold">
            {money(item.amount)}
          </p>
          <p className="break-words text-sm">
            {item.creator_name || "Creator"}
            {!item.creator_name && item.user_id && (
              <span className="ml-1 break-all font-mono text-xs text-muted-foreground">
                {item.user_id}
              </span>
            )}
          </p>
          {item.creator_email && (
            <p className="flex items-center gap-1.5 break-all text-sm text-muted-foreground">
              <Mail size={14} className="shrink-0" />
              {item.creator_email}
            </p>
          )}
          <p className="text-xs text-muted-foreground">
            Requested {when(item.requested_at)}
          </p>
          <p className="break-all text-xs text-muted-foreground">
            Request ID: {id}
          </p>
        </div>

        <span
          className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${
            WITHDRAWAL_TONE[status] || "bg-secondary text-muted-foreground"
          }`}
        >
          {status === "successful" ? (
            <CheckCircle2 size={12} />
          ) : status === "failed" ? (
            <XCircle size={12} />
          ) : (
            <Clock size={12} />
          )}
          {titleise(status)}
        </span>
      </div>

      {item.funds_reserved === false && (
        <p className="mt-3 flex items-center gap-2 rounded-lg bg-amber-500/10 p-2 text-sm text-amber-700">
          <AlertCircle size={16} className="shrink-0" />
          Test request. No wallet funds are reserved for it.
        </p>
      )}

      {item.payout_reference && (
        <p className="mt-3 break-all text-sm">
          Payout reference: {item.payout_reference}
        </p>
      )}
      {item.remarks && item.remarks !== item.failure_reason && (
        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-muted-foreground">
          Remarks: {item.remarks}
        </p>
      )}
      {item.failure_reason && (
        <p className="mt-1 whitespace-pre-wrap break-words text-sm text-destructive">
          Rejection reason: {item.failure_reason}
        </p>
      )}
      {item.processed_at && (
        <p className="mt-1 text-xs text-muted-foreground">
          Processed {when(item.processed_at)}
        </p>
      )}

      <PayoutDestination item={item} />

      {isOpen(status) && (
        <div className="mt-5 grid gap-4 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-border p-4">
            <div className="text-sm font-semibold">Approve</div>
            <div className="space-y-1.5">
              <Label htmlFor={`reference-${id}`}>
                Bank or UPI transaction reference
                <span className="ml-1 text-destructive">*</span>
              </Label>
              <Input
                id={`reference-${id}`}
                value={reference}
                onChange={(event) => setReference(event.target.value)}
                placeholder="Fill in after you've sent the money"
                maxLength={255}
                disabled={locked}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`remarks-${id}`}>Note to creator (optional)</Label>
              <Textarea
                id={`remarks-${id}`}
                value={remarks}
                onChange={(event) => setRemarks(event.target.value)}
                rows={2}
                disabled={locked}
              />
            </div>
            <Button
              type="button"
              size="sm"
              className="rounded-full"
              disabled={locked}
              onClick={askApprove}
              data-testid={`approve-${id}`}
            >
              {busy ? (
                <Loader2 size={15} className="mr-1 animate-spin" />
              ) : (
                <CheckCircle2 size={15} className="mr-1" />
              )}
              Mark as paid
            </Button>
          </div>

          <div className="space-y-3 rounded-xl border border-border p-4">
            <div className="text-sm font-semibold">Reject</div>
            <div className="space-y-1.5">
              <Label htmlFor={`reason-${id}`}>
                Reason shown to the creator
                <span className="ml-1 text-destructive">*</span>
              </Label>
              <Textarea
                id={`reason-${id}`}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                rows={3}
                maxLength={2000}
                disabled={locked}
              />
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="rounded-full"
              disabled={locked}
              onClick={askReject}
              data-testid={`reject-${id}`}
            >
              <XCircle size={15} className="mr-1" />
              Reject request
            </Button>
          </div>
        </div>
      )}

      <AlertDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming === "approve"
                ? `Mark ${money(item.amount)} as paid?`
                : "Reject this withdrawal?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming === "approve"
                ? "Only do this after the bank or UPI transfer has actually gone through. This records the payout; it does not send any money."
                : `The reserved ${money(item.amount)} goes back to the creator's available balance, and they'll see your reason.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirm}>
              {confirming === "approve" ? "Yes, I've paid" : "Reject"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </article>
  );
}

// Admins need the full, unmasked details to send the money, so this is the
// one place they're shown in the clear.
function PayoutDestination({ item }) {
  const isBank = item.payout_method === "bank_account";
  const isUpi = item.payout_method === "upi";

  return (
    <div className="mt-4 rounded-xl border border-border bg-muted/20 p-4">
      <div className="mb-3 flex items-center gap-2">
        {isBank ? (
          <Landmark size={18} className="text-primary" />
        ) : (
          <Wallet size={18} className="text-primary" />
        )}
        <h3 className="font-semibold">Send the money to</h3>
      </div>

      {!isBank && !isUpi && (
        <p className="text-sm text-muted-foreground">
          No payout details came back with this request. Don't send money
          until you've confirmed the destination with the creator.
        </p>
      )}

      {isBank && (
        <div className="grid gap-3 sm:grid-cols-3">
          <CopyField label="Account holder" value={item.account_holder_name} />
          <CopyField label="Account number" value={item.account_number} />
          <CopyField label="IFSC code" value={item.ifsc_code} />
        </div>
      )}

      {isUpi && <CopyField label="UPI ID" value={item.upi_id} />}
    </div>
  );
}

function CopyField({ label, value }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(value));
      toast.success(`${label} copied`);
    } catch {
      toast.error(`Could not copy ${label.toLowerCase()}`);
    }
  };

  return (
    <div className="min-w-0">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="flex items-center gap-2">
        <p className="break-all text-sm font-medium">
          {value || "Not provided"}
        </p>
        {value && (
          <button
            type="button"
            onClick={copy}
            className="shrink-0 text-muted-foreground hover:text-foreground"
            aria-label={`Copy ${label.toLowerCase()}`}
          >
            <Copy size={14} />
          </button>
        )}
      </div>
    </div>
  );
}
