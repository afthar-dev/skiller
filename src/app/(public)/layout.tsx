import type { ReactNode } from "react";
import { PublicHeader } from "@/components/shell/public-header";
import { SiteFooter } from "@/components/site-footer";

export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PublicHeader />
      <main className="flex-1">{children}</main>
      <SiteFooter className="pb-[env(safe-area-inset-bottom)]" />
    </>
  );
}
