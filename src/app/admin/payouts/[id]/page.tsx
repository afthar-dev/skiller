"use client";

import { useParams } from "next/navigation";
import { PayoutDetail } from "@/features/admin-money";

export default function AdminPayoutPage() {
  const { id } = useParams<{ id: string }>();
  return <PayoutDetail payoutId={id} />;
}
