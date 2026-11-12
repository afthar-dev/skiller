import type { Metadata } from "next";
import { NotificationsList } from "@/features/notifications";

export const metadata: Metadata = { title: "Notifications", robots: { index: false } };

export default function NotificationsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Notifications</h1>
      <NotificationsList />
    </div>
  );
}
