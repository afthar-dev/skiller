import type { ReactNode } from "react";
import { RequireAuth } from "@/features/auth";

// Everything under (member) needs a signed-in session. The client gate redirects visitors to sign-in.
// Uploads live in the root provider, so they keep going while the member moves between pages.
export default function MemberLayout({ children }: { children: ReactNode }) {
  return <RequireAuth>{children}</RequireAuth>;
}
