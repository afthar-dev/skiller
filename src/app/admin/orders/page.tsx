import type { Metadata } from "next";
import { OrdersList } from "@/features/admin-money";

export const metadata: Metadata = { title: "Orders" };

export default function AdminOrdersListPage() {
  return <OrdersList />;
}
