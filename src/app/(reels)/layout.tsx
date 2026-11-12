import type { ReactNode } from "react";
import { ReelsShell } from "@/components/shell/reels-shell";

// The reel feed is open to everyone; what needs an account (Following, likes, comments) asks for it in place.
export default function ReelsLayout({ children }: { children: ReactNode }) {
  return <ReelsShell>{children}</ReelsShell>;
}
