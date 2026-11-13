import type { Metadata } from "next";
import { RefundsList } from "@/features/admin-money";

export const metadata: Metadata = { title: "Refunds" };

export default function AdminRefundsListPage() {
  return <RefundsList />;
}
