import type { Metadata } from "next";
import { NewReelForm } from "@/features/studio-reels";

export const metadata: Metadata = { title: "New reel" };

export default function NewReelPage() {
  return (
    <div className="flex flex-col gap-5">
      <h1 className="font-display text-2xl font-bold">New reel</h1>
      <NewReelForm />
    </div>
  );
}
