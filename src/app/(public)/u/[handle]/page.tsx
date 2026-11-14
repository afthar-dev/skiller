import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { LiveProfileHeader, ProfileActions, ProfileSections } from "@/features/profile";
import { getPublicProfile } from "@/features/profile/server";
import type { PublicProfile } from "@/features/profile";
import { env } from "@/lib/env";
import { missingMetadata, pageMetadata } from "@/lib/seo/site";
import { ProfileTabs } from "./profile-tabs";

type Props = { params: Promise<{ handle: string }> };

const describe = (p: PublicProfile) => p.headline ?? p.about?.slice(0, 160) ?? `${p.displayName} on Skiller`;

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { handle } = await params;
  const profile = await getPublicProfile(handle);
  if (!profile) return missingMetadata("Profile not found");
  return pageMetadata({ title: `${profile.displayName} (@${profile.handle})`, description: describe(profile), path: `/u/${profile.handle}`, type: "profile" });
}

/** Only fields that are already public go in here. `<` is escaped so a name can never close the script tag. */
function jsonLd(profile: PublicProfile): string {
  const url = `${env.siteUrl}/u/${profile.handle}`;
  const sameAs = (profile.links ?? []).map((l) => l.url).filter((u): u is string => typeof u === "string" && /^https?:\/\//i.test(u));
  const data = {
    "@context": "https://schema.org",
    "@type": "ProfilePage",
    dateModified: profile.updatedAt,
    mainEntity: {
      "@type": "Person",
      name: profile.displayName,
      alternateName: profile.handle,
      url,
      ...(profile.headline ? { description: profile.headline } : {}),
      ...(profile.skills.length ? { knowsAbout: profile.skills } : {}),
      ...(sameAs.length ? { sameAs } : {}),
    },
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function ProfilePage({ params }: Props) {
  const { handle } = await params;
  const profile = await getPublicProfile(handle);
  if (!profile) notFound();
  return (
    <article className="mx-auto w-full max-w-3xl pb-10 sm:px-6 sm:pt-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(profile) }} />
      <LiveProfileHeader profile={profile} actions={<ProfileActions handle={profile.handle} />} />
      <ProfileTabs handle={profile.handle}>
        <ProfileSections profile={profile} />
      </ProfileTabs>
    </article>
  );
}
