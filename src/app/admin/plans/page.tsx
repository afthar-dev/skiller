import type { Metadata } from "next";
import { PlansPage } from "@/features/admin-money";

export const metadata: Metadata = { title: "Plans" };

export default function AdminPlansPagePage() {
  return <PlansPage />;
}
