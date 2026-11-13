import type { Metadata } from "next";
import { ModerationQueue } from "@/features/admin-moderation";

export const metadata: Metadata = { title: "Moderation" };

export default function AdminModerationPage() {
  return <ModerationQueue />;
}
