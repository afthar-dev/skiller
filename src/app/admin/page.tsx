import type { Metadata } from "next";
import { AdminHome } from "@/features/admin-home";

export const metadata: Metadata = { title: "Overview" };

export default function AdminHomePage() {
  return <AdminHome />;
}
