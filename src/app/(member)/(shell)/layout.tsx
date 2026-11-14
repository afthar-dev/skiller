import type { ReactNode } from "react";
import { BottomNav } from "@/components/shell/bottom-nav";
import { MemberSidebar, MemberTopBar } from "@/components/shell/member-sidebar";
import { SiteFooter } from "@/components/site-footer";

// Phone: top bar plus bottom nav. From 1024 px: left sidebar. Onboarding sits outside this shell.
export default function ShellLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-1 flex-col lg:pl-64">
      <MemberSidebar />
      <MemberTopBar />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 lg:max-w-4xl lg:px-8 lg:py-10">{children}</main>
      {/* On a phone the bottom nav is fixed over the end of the page, so the footer leaves room for it. */}
      <SiteFooter className="pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0" />
      <BottomNav />
    </div>
  );
}
