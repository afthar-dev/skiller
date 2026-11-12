import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ReelsView, type Reel } from "@/features/reels";
import { getReel } from "@/features/reels/server";

type Props = { params: Promise<{ id: string }> };

const oneLine = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
};
const who = (reel: Reel) => reel.creator.displayName ?? reel.creator.handle ?? "a creator";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const reel = await getReel(id);
  if (!reel) return { title: "Reel not found", robots: { index: false } };
  const title = reel.caption.trim() ? oneLine(reel.caption, 70) : `Reel by ${who(reel)}`;
  const description = reel.caption.trim() ? oneLine(reel.caption, 200) : `Watch this reel by ${who(reel)} on Skiller.`;
  const url = `/reels/${reel.id}`;
  const poster = reel.media?.poster ?? null;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      title,
      description,
      url,
      type: "video.other",
      ...(poster ? { images: [{ url: poster, width: 1080, height: 1920 }] } : {}),
      ...(reel.media ? { videos: [{ url: reel.media.hls, type: "application/vnd.apple.mpegurl", width: 1080, height: 1920 }] } : {}),
    },
    twitter: { card: poster ? "summary_large_image" : "summary", title, description, ...(poster ? { images: [poster] } : {}) },
  };
}

export default async function ReelPage({ params }: Props) {
  const { id } = await params;
  const reel = await getReel(id);
  if (!reel) notFound();
  // Opens on this reel; scrolling goes on into For you without repeating it.
  return <ReelsView kind="forYou" first={reel} />;
}
