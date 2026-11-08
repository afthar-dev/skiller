import type { Metadata } from "next";
import { OrdersList } from "@/features/orders";

export const metadata: Metadata = { title: "Orders" };

export default function OrdersPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Orders</h1>
      <p className="text-sm text-muted-foreground">Your purchases, with invoices. You can ask for a refund within 7 days of paying.</p>
      <OrdersList />
    </div>
  );
}
