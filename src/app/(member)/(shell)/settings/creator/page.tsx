import type { Metadata } from "next";
import { BecomeCreator } from "@/features/settings";

export const metadata: Metadata = { title: "Creator" };

export default function CreatorPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Creator</h1>
      <BecomeCreator />
    </div>
  );
}
