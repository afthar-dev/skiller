import type { Metadata } from "next";
import { PayoutsList } from "@/features/admin-money";

export const metadata: Metadata = { title: "Payouts" };

export default function AdminPayoutsListPage() {
  return <PayoutsList />;
}
