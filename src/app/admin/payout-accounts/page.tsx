import type { Metadata } from "next";
import { PayoutAccountsList } from "@/features/admin-money";

export const metadata: Metadata = { title: "Payout accounts" };

export default function AdminPayoutAccountsListPage() {
  return <PayoutAccountsList />;
}
