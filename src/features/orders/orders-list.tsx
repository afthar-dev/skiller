"use client";

import { useState } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { ApiError, friendlyMessage } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import { fetchDocumentUrl, useOrders, type DocumentKind, type Order } from "./queries";
import { RefundDialog } from "./refund-dialog";
import { isRefundWindowOpen } from "./refund-window";

const STATUS_LABELS: Record<Order["status"], string> = {
  CREATED: "Awaiting payment",
  PAID: "Paid",
  FAILED: "Failed",
  EXPIRED: "Expired",
  REFUNDED: "Refunded",
  PARTIALLY_REFUNDED: "Partly refunded",
};

const REFUND_LABELS: Record<NonNullable<Order["refund"]>["status"], string> = {
  REQUESTED: "Refund requested",
  APPROVED: "Refund approved",
  PROCESSING: "Refund being processed",
  PROCESSED: "Refund processed",
};

const when = new Intl.DateTimeFormat("en", { dateStyle: "medium" });
const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : when.format(d);
};

/** Opens a signed URL in a new tab; if the browser blocks the pop-up, goes there in this tab. */
function openDocument(url: string) {
  if (!window.open(url, "_blank", "noopener")) window.location.assign(url);
}

/** My orders: what was bought, what was paid, the invoice, the credit note once refunded, and a refund request while it is allowed. */
export function OrdersList() {
  const orders = useOrders();
  const [message, setMessage] = useState<{ id: string; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [refunding, setRefunding] = useState<Order | null>(null);

  if (orders.isPending) return <Loading label="Loading your orders" />;
  if (orders.isError) return <ErrorState error={orders.error} onRetry={() => void orders.refetch()} />;
  const items = orders.data.pages.flatMap((p) => p.items);
  if (items.length === 0) return <Empty title="No orders yet" hint="When you buy a course it shows up here, with its invoice." />;

  async function download(kind: DocumentKind, documentId: string, orderId: string) {
    setMessage(null);
    setBusy(`${kind}:${documentId}`);
    try {
      openDocument(await fetchDocumentUrl(kind, documentId));
    } catch (e) {
      setMessage({
        id: orderId,
        text: e instanceof ApiError && e.status === 409 ? "It is still being prepared. Try again in a minute." : friendlyMessage(e),
      });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-border rounded-lg border border-border">
        {items.map((order) => {
          const canRefund = order.refund === null && isRefundWindowOpen(order);
          return (
            <li key={order.id} className="flex flex-col gap-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold break-words">{order.items.map((i) => i.title).join(", ")}</p>
                  <p className="text-sm text-muted-foreground">
                    {day(order.paidAt ?? order.createdAt)}
                    {order.couponCode ? ` · Coupon ${order.couponCode}` : ""}
                  </p>
                </div>
                <div className="shrink-0 text-right">
                  <p className="font-display font-extrabold tabular-nums">{formatPaise(order.totalPaise)}</p>
                  <p className="text-sm text-muted-foreground">{STATUS_LABELS[order.status]}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {order.invoiceId && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy === `invoice:${order.invoiceId}`}
                    onClick={() => void download("invoice", order.invoiceId as string, order.id)}
                  >
                    Download invoice
                  </Button>
                )}
                {order.creditNoteId && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy === `credit-note:${order.creditNoteId}`}
                    onClick={() => void download("credit-note", order.creditNoteId as string, order.id)}
                  >
                    Download credit note
                  </Button>
                )}
                {canRefund && (
                  <Button variant="ghost" size="sm" onClick={() => setRefunding(order)}>
                    Request refund
                  </Button>
                )}
                {order.refund && <p className="self-center text-sm text-muted-foreground">{REFUND_LABELS[order.refund.status]}</p>}
              </div>
              {message?.id === order.id && (
                <p role="alert" className="text-sm text-error">
                  {message.text}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {orders.hasNextPage && (
        <Button variant="outline" className="self-center" disabled={orders.isFetchingNextPage} onClick={() => void orders.fetchNextPage()}>
          {orders.isFetchingNextPage ? "Loading" : "Load more"}
        </Button>
      )}

      {refunding && (
        <RefundDialog
          order={refunding}
          open
          onOpenChange={(open) => {
            if (!open) setRefunding(null);
          }}
        />
      )}
    </div>
  );
}
