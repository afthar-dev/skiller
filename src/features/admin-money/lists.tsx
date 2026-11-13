"use client";

import { AdminPage, DataTable, StatusChip, formatDateTime, oneOf, useUrlFilters, type Column } from "@/features/admin-kit";
import { bpsToPercent, formatPaise } from "@/lib/money/format";
import { FilterBar } from "./filter-bar";
import { ORDER_STATUSES, SUBSCRIPTION_STATUSES, useOrders, useSubscriptions, type AdminOrder, type Subscription } from "./queries";

const ORDER_COLUMNS: Column<AdminOrder>[] = [
  {
    id: "order",
    header: "Order",
    cell: (o) => (
      <div className="flex min-w-0 flex-col">
        <span className="font-medium break-all">{o.id}</span>
        <span className="text-xs break-all text-muted-foreground">{o.razorpayPaymentId ?? "No payment id"}</span>
      </div>
    ),
  },
  { id: "status", header: "Status", cell: (o) => <StatusChip status={o.status} /> },
  {
    id: "total",
    header: "Total",
    cell: (o) => (
      <div className="flex flex-col">
        <span className="font-medium">{formatPaise(o.totalPaise)}</span>
        {o.couponCode && (
          <span className="text-xs text-muted-foreground">
            {o.couponCode}: -{formatPaise(o.discountPaise)}
          </span>
        )}
      </div>
    ),
  },
  { id: "buyer", header: "Buyer", cell: (o) => <span className="break-all">{o.buyerId}</span> },
  { id: "seller", header: "Seller", cell: (o) => <span className="break-all">{o.sellerOwnerType} {o.sellerOwnerId}</span> },
  { id: "commission", header: "Commission", cell: (o) => `${bpsToPercent(o.commissionBps)}%` },
  {
    id: "refund",
    header: "Refund",
    cell: (o) => (o.refund ? <StatusChip status={o.refund.status} /> : "—"),
  },
  {
    id: "when",
    header: "Placed",
    cell: (o) => (
      <div className="flex flex-col">
        <span>{formatDateTime(o.createdAt)}</span>
        {o.fulfilmentFailedAt && <span className="text-xs text-error">Delivery failed {formatDateTime(o.fulfilmentFailedAt)}</span>}
      </div>
    ),
  },
];

/** `/admin/orders`: every order, newest first. Read only; amounts are the API's strings. */
export function OrdersList() {
  const url = useUrlFilters(["status", "buyerId", "sellerOwnerId", "razorpayPaymentId", "from", "to"] as const);
  const filters = { ...url.values, status: oneOf(url.values.status, ORDER_STATUSES) };
  const query = useOrders(filters, url.cursor);
  return (
    <AdminPage title="Orders" description="Every order on the platform, newest first. Dates are IST days.">
      <FilterBar
        label="Filter orders"
        url={url}
        fields={[
          { name: "status", label: "Status", kind: "select", options: ORDER_STATUSES },
          { name: "buyerId", label: "Buyer id", kind: "text" },
          { name: "sellerOwnerId", label: "Seller id", kind: "text" },
          { name: "razorpayPaymentId", label: "Payment id", kind: "text" },
          { name: "from", label: "From", kind: "date" },
          { name: "to", label: "To", kind: "date" },
        ]}
      />
      <DataTable label="Orders" columns={ORDER_COLUMNS} rowKey={(o) => o.id} query={query} cursor={url.cursor} onCursor={url.setCursor} empty={{ title: "No orders yet" }} filtered={url.active > 0} onClear={url.clear} />
    </AdminPage>
  );
}

const SUBSCRIPTION_COLUMNS: Column<Subscription>[] = [
  { id: "owner", header: "Owner", cell: (s) => <span className="break-all">{s.ownerType} {s.ownerId}</span> },
  { id: "plan", header: "Plan", cell: (s) => `${s.plan.name} (${s.plan.key})` },
  { id: "price", header: "Price", cell: (s) => `${formatPaise(s.plan.pricePaise, { free: true })} / ${s.plan.interval === "YEAR" ? "year" : "month"}` },
  { id: "status", header: "Status", cell: (s) => <StatusChip status={s.status} /> },
  {
    id: "period",
    header: "Current period ends",
    cell: (s) => (
      <div className="flex flex-col">
        <span>{formatDateTime(s.currentPeriodEnd)}</span>
        {s.cancelAtPeriodEnd && <span className="text-xs text-muted-foreground">Cancels at period end</span>}
        {s.graceEndsAt && <span className="text-xs text-muted-foreground">Grace until {formatDateTime(s.graceEndsAt)}</span>}
      </div>
    ),
  },
  { id: "created", header: "Started", cell: (s) => formatDateTime(s.createdAt) },
];

/** `/admin/subscriptions`: every subscription, newest first. Read only. */
export function SubscriptionsList() {
  const url = useUrlFilters(["status", "ownerType", "ownerId", "planKey", "from", "to"] as const);
  const filters = { ...url.values, status: oneOf(url.values.status, SUBSCRIPTION_STATUSES), ownerType: oneOf(url.values.ownerType, ["USER", "ORG"] as const) };
  const query = useSubscriptions(filters, url.cursor);
  return (
    <AdminPage title="Subscriptions" description="Creator and organisation plans, newest first. Dates are IST days.">
      <FilterBar
        label="Filter subscriptions"
        url={url}
        fields={[
          { name: "status", label: "Status", kind: "select", options: SUBSCRIPTION_STATUSES },
          { name: "ownerType", label: "Owner type", kind: "select", options: ["USER", "ORG"] },
          { name: "ownerId", label: "Owner id", kind: "text" },
          { name: "planKey", label: "Plan key", kind: "text" },
          { name: "from", label: "From", kind: "date" },
          { name: "to", label: "To", kind: "date" },
        ]}
      />
      <DataTable label="Subscriptions" columns={SUBSCRIPTION_COLUMNS} rowKey={(s) => s.id} query={query} cursor={url.cursor} onCursor={url.setCursor} empty={{ title: "No subscriptions yet" }} filtered={url.active > 0} onClear={url.clear} />
    </AdminPage>
  );
}
