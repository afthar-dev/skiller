import type { Metadata } from "next";
import { NewRolePage } from "@/features/admin-roles";

export const metadata: Metadata = { title: "New role" };

export default function AdminNewRolePage() {
  return <NewRolePage />;
}
