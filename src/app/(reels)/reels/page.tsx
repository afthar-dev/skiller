import type { Metadata } from "next";
import { ReelsView } from "@/features/reels";

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export const metadata: Metadata = {
  title: "Reels",
  description: "Short videos from Skiller creators: tips, behind the scenes and quick lessons.",
  alternates: { canonical: "/reels" },
};

export default async function ReelsPage({ searchParams }: Props) {
  const { tab } = await searchParams;
  return <ReelsView kind={tab === "following" ? "following" : "forYou"} />;
}
