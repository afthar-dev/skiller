"use client";

import { useParams } from "next/navigation";
import { EditRolePage } from "@/features/admin-roles";

export default function AdminRolePage() {
  const { id } = useParams<{ id: string }>();
  return <EditRolePage roleId={id} />;
}
