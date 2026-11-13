"use client";

import { useParams } from "next/navigation";
import { CampaignDetail } from "@/features/admin-campaigns";

export default function AdminCampaignPage() {
  const { id } = useParams<{ id: string }>();
  return <CampaignDetail campaignId={id} />;
}
