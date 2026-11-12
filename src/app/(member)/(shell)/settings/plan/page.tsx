import type { Metadata } from "next";
import { PlanPage } from "@/features/subscription";

export const metadata: Metadata = { title: "Plan" };

export default function SettingsPlanPage() {
  return <PlanPage />;
}
