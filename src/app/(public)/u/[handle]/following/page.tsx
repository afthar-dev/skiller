import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PeopleList } from "@/features/profile";
import { getPublicProfile } from "@/features/profile/server";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const profile = await getPublicProfile(handle);
  if (!profile) return { title: "Profile not found", robots: { index: false } };
  return { title: `Followed by ${profile.displayName}`, alternates: { canonical: `/u/${profile.handle}/following` }, robots: { index: false } };
}

export default async function FollowingPage({ params }: Props) {
  const { handle } = await params;
  const profile = await getPublicProfile(handle);
  if (!profile) notFound();
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6">
      <Link href={`/u/${profile.handle}`} className="rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
        Back to {profile.displayName}
      </Link>
      <h1 className="mt-2 font-display text-2xl font-bold">Following</h1>
      <PeopleList handle={profile.handle} kind="following" />
    </div>
  );
}
