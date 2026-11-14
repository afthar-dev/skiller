import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PeopleList } from "@/features/profile";
import { missingMetadata, pageMetadata } from "@/lib/seo/site";
import { getPublicProfile } from "@/features/profile/server";

type Props = { params: Promise<{ handle: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const profile = await getPublicProfile(handle);
  if (!profile) return missingMetadata("Profile not found");
  // A list of people is for visitors; the profile itself is the page to index.
  return pageMetadata({
    title: `Followers of ${profile.displayName}`,
    description: `The people who follow ${profile.displayName} on Skiller.`,
    path: `/u/${profile.handle}/followers`,
    noindex: true,
  });
}

export default async function FollowersPage({ params }: Props) {
  const { handle } = await params;
  const profile = await getPublicProfile(handle);
  if (!profile) notFound();
  return (
    <div className="mx-auto w-full max-w-xl px-4 py-6">
      <Link href={`/u/${profile.handle}`} className="rounded-sm text-sm text-muted-foreground underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
        Back to {profile.displayName}
      </Link>
      <h1 className="mt-2 font-display text-2xl font-bold">Followers</h1>
      <PeopleList handle={profile.handle} kind="followers" />
    </div>
  );
}
