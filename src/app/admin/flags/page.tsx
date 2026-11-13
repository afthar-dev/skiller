import type { Metadata } from "next";
import { FlagsManager } from "@/features/admin-settings";

export const metadata: Metadata = { title: "Feature flags" };

export default function AdminFlagsPage() {
  return <FlagsManager />;
}
