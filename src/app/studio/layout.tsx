import type { Metadata } from "next";
import type { ReactNode } from "react";
import { StudioShell } from "@/components/shell/studio-shell";
import { RequireAuth } from "@/features/auth";

export const metadata: Metadata = { title: { default: "Studio", template: "%s | Studio" }, robots: { index: false } };

// Studio is signed-in only. Uploads live in the root provider, so a video keeps going while the creator moves between pages and areas.
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <StudioShell>{children}</StudioShell>
    </RequireAuth>
  );
}
