import type { Metadata } from "next";
import { AnalyticsPage } from "@/features/admin-analytics";

export const metadata: Metadata = { title: "Analytics" };

export default function AdminAnalyticsPage() {
  return <AnalyticsPage />;
}
