import type { Metadata } from "next";
import type { ReactNode } from "react";
import { StudioShell } from "@/components/shell/studio-shell";
import { RequireAuth } from "@/features/auth";
import { UploadProvider } from "@/lib/upload";

export const metadata: Metadata = { title: { default: "Studio", template: "%s | Studio" }, robots: { index: false } };

// Studio is signed-in only. Uploads live in the provider, so a video keeps going while the creator moves between pages.
export default function StudioLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <UploadProvider>
        <StudioShell>{children}</StudioShell>
      </UploadProvider>
    </RequireAuth>
  );
}
