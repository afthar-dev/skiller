import type { Metadata } from "next";
import { EarningsPage } from "@/features/wallet";

export const metadata: Metadata = { title: "Earnings" };

export default function StudioEarningsPage() {
  return <EarningsPage />;
}
