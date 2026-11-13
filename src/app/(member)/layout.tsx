import type { ReactNode } from "react";
import { RequireAuth } from "@/features/auth";
import { MessagingLive } from "@/features/messaging";

// Everything under (member) needs a signed-in session. The client gate redirects visitors to sign-in.
// The live message stream (one per tab) stays open across the member area.
// Uploads live in the root provider, so they keep going while the member moves between pages.
export default function MemberLayout({ children }: { children: ReactNode }) {
  return (
    <RequireAuth>
      <MessagingLive />
      {children}
    </RequireAuth>
  );
}
