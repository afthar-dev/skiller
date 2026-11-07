import type { Metadata } from "next";
import { NotificationPreferences } from "@/features/settings";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Notifications</h1>
      <p className="text-sm text-muted-foreground">Choose what reaches you in the app and by email. Changes save as you make them.</p>
      <NotificationPreferences />
    </div>
  );
}
