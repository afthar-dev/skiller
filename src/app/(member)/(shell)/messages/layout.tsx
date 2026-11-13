import type { Metadata } from "next";
import type { ReactNode } from "react";
import { MessagesShell } from "@/features/messaging";

export const metadata: Metadata = { title: "Messages", robots: { index: false } };

export default function MessagesLayout({ children }: { children: ReactNode }) {
  return <MessagesShell>{children}</MessagesShell>;
}
