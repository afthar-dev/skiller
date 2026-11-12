import type { ReactNode } from "react";
import { RequireAuth } from "@/features/auth";
import { UploadProvider } from "@/lib/upload";

// Everything under (member) needs a signed-in session. The client gate redirects visitors to sign-in.
// Uploads live in the provider, so they keep going while the member moves between pages.
export default function MemberLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <UploadProvider>{children}</UploadProvider>
    </RequireAuth>
  );
}
