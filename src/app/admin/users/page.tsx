import type { Metadata } from "next";
import { UsersList } from "@/features/admin-users";

export const metadata: Metadata = { title: "Users" };

export default function AdminUsersPage() {
  return <UsersList />;
}
