"use client";

import type { ComponentProps } from "react";
import { useSession } from "@/features/auth";
import { ProfileHeader } from "./profile-header";
import { useAssetImage } from "./use-asset-image";

/**
 * The profile header with its pictures. Everyone's come from the API's public URLs; the owner's own are read again from their session so a
 * new picture shows at once, before the cached page catches up.
 */
export function LiveProfileHeader(props: Omit<ComponentProps<typeof ProfileHeader>, "avatarUrl" | "bannerUrl">) {
  const { me } = useSession();
  const own = me?.profile.handle.toLowerCase() === props.profile.handle.toLowerCase();
  const ownAvatar = useAssetImage(own ? me?.profile.avatarAssetId : null, "256");
  const ownBanner = useAssetImage(own ? me?.profile.bannerAssetId : null, "1024");
  const { avatarUrl, bannerUrl } = props.profile;
  return <ProfileHeader {...props} avatarUrl={ownAvatar ?? avatarUrl ?? null} bannerUrl={ownBanner ?? bannerUrl ?? null} />;
}
