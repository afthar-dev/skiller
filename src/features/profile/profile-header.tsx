import { BadgeCheck, MapPin } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { colourFor, initials, safeHref } from "./format";
import type { PublicProfile } from "./types";

type HeaderProfile = Pick<
  PublicProfile,
  "handle" | "displayName" | "headline" | "location" | "links" | "followersCount" | "followingCount" | "isCreator" | "verifiedAt"
>;

const link =
  "rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60";

/** Colour block banner, initials avatar, name and counts. No images this phase. */
export function ProfileHeader({ profile, actions }: { profile: HeaderProfile; actions?: ReactNode }) {
  const colour = colourFor(profile.handle);
  const links = (profile.links ?? []).flatMap((l) => {
    const href = safeHref(l.url);
    return href && l.label ? [{ label: l.label, href }] : [];
  });
  return (
    <header>
      <div aria-hidden className="h-28 w-full rounded-b-xl sm:h-40 sm:rounded-xl" style={{ background: `linear-gradient(135deg, ${colour}, hsl(0 0% 12%))` }} />
      <div className="px-4 sm:px-0">
        <div className="-mt-10 flex items-end justify-between gap-3">
          <Avatar className="size-20 border-4 border-background text-2xl" aria-hidden>
            <AvatarFallback className="font-display font-bold text-white" style={{ backgroundColor: colour }}>
              {initials(profile.displayName)}
            </AvatarFallback>
          </Avatar>
          {actions}
        </div>
        <h1 className="mt-3 font-display text-2xl font-bold break-words">{profile.displayName}</h1>
        <p className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          <span>@{profile.handle}</span>
          {profile.isCreator && <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">Creator</span>}
          {profile.verifiedAt && (
            <span className="inline-flex items-center gap-1 text-xs">
              <BadgeCheck className="size-4" aria-hidden /> Verified
            </span>
          )}
        </p>
        {profile.headline && <p className="mt-2 break-words">{profile.headline}</p>}
        {profile.location && (
          <p className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-4" aria-hidden /> {profile.location}
          </p>
        )}
        <p className="mt-3 flex gap-5 text-sm">
          <Link href={`/u/${profile.handle}/followers`} className={link}>
            <strong>{profile.followersCount}</strong> {profile.followersCount === 1 ? "follower" : "followers"}
          </Link>
          <Link href={`/u/${profile.handle}/following`} className={link}>
            <strong>{profile.followingCount}</strong> following
          </Link>
        </p>
        {links.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {links.map((l) => (
              <li key={l.href}>
                <a href={l.href} rel="noopener noreferrer nofollow ugc" target="_blank" className={`${link} text-primary`}>
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </header>
  );
}
