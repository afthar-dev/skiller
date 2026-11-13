import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AdminShell } from "@/features/admin-kit";
import { RequireAuth } from "@/features/auth";

export const metadata: Metadata = { title: { default: "Admin", template: "%s | Admin" }, robots: { index: false, follow: false } };

// Admin is signed-in staff only and renders on the client: the session decides what it shows. A member with no admin permission gets the 404 page.
export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <AdminShell>{children}</AdminShell>
    </RequireAuth>
  );
}
