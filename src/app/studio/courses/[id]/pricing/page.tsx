import type { Metadata } from "next";
import { PricingTab } from "@/features/studio-courses";

export const metadata: Metadata = { title: "Pricing" };

export default async function CoursePricingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PricingTab courseId={id} />;
}
