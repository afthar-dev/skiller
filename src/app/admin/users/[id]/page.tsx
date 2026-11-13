"use client";

import { useParams } from "next/navigation";
import { UserDetail } from "@/features/admin-users";

export default function AdminUserPage() {
  const { id } = useParams<{ id: string }>();
  return <UserDetail userId={id} />;
}
