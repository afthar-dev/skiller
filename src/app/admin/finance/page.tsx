import type { Metadata } from "next";
import { FinancePage } from "@/features/admin-money";

export const metadata: Metadata = { title: "Finance" };

export default function AdminFinancePagePage() {
  return <FinancePage />;
}
