import type { Metadata } from "next";
import { SavedReels } from "@/features/reels";

export const metadata: Metadata = { title: "Saved reels" };

export default function SavedReelsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Saved reels</h1>
      <SavedReels />
    </div>
  );
}
