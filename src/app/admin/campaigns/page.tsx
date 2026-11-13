import type { Metadata } from "next";
import { CampaignsList } from "@/features/admin-campaigns";

export const metadata: Metadata = { title: "Campaigns" };

export default function AdminCampaignsPage() {
  return <CampaignsList />;
}
