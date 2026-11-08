import type { Metadata } from "next";
import type { ReactNode } from "react";
import { LearnShell } from "@/features/learn";

export const metadata: Metadata = { title: "Learn", robots: { index: false } };

// Lessons have their own frame (top bar, outline) and no bottom nav. The (member) layout above already requires a signed-in session.
export default async function LearnLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <LearnShell slug={slug}>{children}</LearnShell>;
}
