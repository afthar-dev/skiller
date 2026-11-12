"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { UploadField } from "@/components/upload-field";
import { useSession } from "@/features/auth";
import { friendlyMessage } from "@/lib/api";
import { BannerImage, ProfileAvatar } from "./profile-image";
import { useUpdateProfile } from "./queries";
import { useAssetImage } from "./use-asset-image";

const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

/** Avatar and banner: pick a picture, wait for the API to finish it, then point the profile at it. */
export function ProfileImagesForm() {
  const { me } = useSession();
  const update = useUpdateProfile();
  const [error, setError] = useState<string | null>(null);
  const avatarUrl = useAssetImage(me?.profile.avatarAssetId, "256");
  const bannerUrl = useAssetImage(me?.profile.bannerAssetId, "1024");
  if (!me) return null;

  async function attach(patch: { avatarAssetId: string | null } | { bannerAssetId: string | null }) {
    setError(null);
    try {
      await update.mutateAsync(patch);
    } catch (e) {
      setError(friendlyMessage(e));
    }
  }

  return (
    <section aria-labelledby="images-heading" className="flex flex-col gap-6">
      <h2 id="images-heading" className="font-display text-lg font-bold">
        Pictures
      </h2>

      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-4">
          <ProfileAvatar url={avatarUrl} name={me.profile.displayName} handle={me.profile.handle} />
          <div className="flex flex-col gap-1">
            <p className="font-medium">Avatar</p>
            {me.profile.avatarAssetId && (
              <Button type="button" variant="outline" size="sm" disabled={update.isPending} onClick={() => void attach({ avatarAssetId: null })}>
                Remove avatar
              </Button>
            )}
          </div>
        </div>
        <UploadField
          purpose="avatar"
          slot="profile-avatar"
          accept={IMAGE_TYPES}
          maxBytes={MAX_IMAGE_BYTES}
          label={me.profile.avatarAssetId ? "Replace avatar" : "Upload avatar"}
          hint="JPEG, PNG or WebP, up to 10 MB. Shown as a circle."
          onReady={(assetId) => void attach({ avatarAssetId: assetId })}
        />
      </div>

      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium">Banner</p>
          {me.profile.bannerAssetId && (
            <Button type="button" variant="outline" size="sm" disabled={update.isPending} onClick={() => void attach({ bannerAssetId: null })}>
              Remove banner
            </Button>
          )}
        </div>
        <div className="relative h-24 w-full overflow-hidden rounded-xl bg-muted sm:h-32" aria-hidden>
          {bannerUrl && <BannerImage url={bannerUrl} />}
        </div>
        <UploadField
          purpose="banner"
          slot="profile-banner"
          accept={IMAGE_TYPES}
          maxBytes={MAX_IMAGE_BYTES}
          label={me.profile.bannerAssetId ? "Replace banner" : "Upload banner"}
          hint="JPEG, PNG or WebP, up to 10 MB. A wide picture works best."
          onReady={(assetId) => void attach({ bannerAssetId: assetId })}
        />
      </div>

      {error && (
        <p role="alert" className="text-sm text-error">
          {error}
        </p>
      )}
    </section>
  );
}
