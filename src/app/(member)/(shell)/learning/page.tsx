import type { Metadata } from "next";
import { LearningList } from "@/features/learn";

export const metadata: Metadata = { title: "My learning" };

export default function LearningPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">My learning</h1>
      <LearningList />
    </div>
  );
}
