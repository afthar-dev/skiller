import type { Metadata } from "next";
import { SubscriptionsList } from "@/features/admin-money";

export const metadata: Metadata = { title: "Subscriptions" };

export default function AdminSubscriptionsListPage() {
  return <SubscriptionsList />;
}
