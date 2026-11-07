import type { Metadata } from "next";
import { SessionsList } from "@/features/settings";

export const metadata: Metadata = { title: "Devices" };

export default function SessionsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Devices</h1>
      <p className="text-sm text-muted-foreground">These devices are signed in to your account. Revoke any you do not recognise.</p>
      <SessionsList />
    </div>
  );
}
