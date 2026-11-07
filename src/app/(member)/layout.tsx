import type { ReactNode } from "react";
import { RequireAuth } from "@/features/auth";

// Everything under (member) needs a signed-in session. The client gate redirects visitors to sign-in.
export default function MemberLayout({ children }: { children: ReactNode }) {
  return <RequireAuth>{children}</RequireAuth>;
}
