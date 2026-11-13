import type { Metadata } from "next";
import { DeadOutbox } from "@/features/admin-audit";

export const metadata: Metadata = { title: "Dead outbox events" };

export default function AdminOutboxPage() {
  return <DeadOutbox />;
}
