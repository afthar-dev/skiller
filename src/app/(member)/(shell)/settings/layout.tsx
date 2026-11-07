import type { Metadata } from "next";
import type { ReactNode } from "react";
import { SettingsNav } from "@/features/settings";

export const metadata: Metadata = { title: "Settings", robots: { index: false } };

// Signed-in only: the (member) layout already gates it. Phone first, so the section links sit above the page.
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-6">
      <SettingsNav />
      {children}
    </div>
  );
}
