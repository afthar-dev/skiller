"use client";

import type { ComponentProps } from "react";
import { useSession } from "@/features/auth";
import { ProfileHeader } from "./profile-header";
import { useAssetImage } from "./use-asset-image";

/**
 * The profile header with the owner's images. The API's profile carries asset ids only; the media route that turns an id into a URL answers
 * for the owner alone, so other people's pictures stay initials until profiles carry their URLs.
 */
export function LiveProfileHeader(props: Omit<ComponentProps<typeof ProfileHeader>, "avatarUrl" | "bannerUrl">) {
  const { me } = useSession();
  const own = me?.profile.handle.toLowerCase() === props.profile.handle.toLowerCase();
  const avatarUrl = useAssetImage(own ? me?.profile.avatarAssetId : null, "256");
  const bannerUrl = useAssetImage(own ? me?.profile.bannerAssetId : null, "1024");
  return <ProfileHeader {...props} avatarUrl={avatarUrl} bannerUrl={bannerUrl} />;
}
