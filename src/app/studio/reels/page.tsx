import type { Metadata } from "next";
import { ReelList } from "@/features/studio-reels";

export const metadata: Metadata = { title: "Reels" };

export default function StudioReelsPage() {
  return <ReelList />;
}
