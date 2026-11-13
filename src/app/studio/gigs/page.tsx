import type { Metadata } from "next";
import { GigList } from "@/features/studio-gigs";

export const metadata: Metadata = { title: "Gigs" };

export default function StudioGigsPage() {
  return <GigList />;
}
