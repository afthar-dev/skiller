import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Logo } from "@/components/logo";

export const metadata: Metadata = {
  title: "Welcome",
  robots: { index: false, follow: false },
};

// Onboarding is a focused first-run step: no bottom nav, no sidebar.
export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-4 pt-[max(1.5rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <header className="py-2">
        <Logo />
      </header>
      <main className="flex flex-1 flex-col justify-center py-8">{children}</main>
    </div>
  );
}
