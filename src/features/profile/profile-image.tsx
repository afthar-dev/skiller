"use client";

import { useState } from "react";
import { colourFor, initials } from "./format";

/** A round avatar: the image when there is one and it loads, otherwise the initials on the member's colour. */
export function ProfileAvatar({ url, name, handle, className = "size-20 text-2xl" }: { url?: string | null; name: string; handle: string; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const showImage = Boolean(url) && failed !== url;
  return (
    <span aria-hidden className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-background font-display font-bold text-white ${className}`} style={{ backgroundColor: colourFor(handle) }}>
      {showImage ? (
        // A plain img: the API serves sized webp renditions from the media host, so next/image adds nothing.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url!} alt="" width={256} height={256} className="size-full object-cover" onError={() => setFailed(url ?? null)} />
      ) : (
        <span data-testid="avatar-initials">{initials(name)}</span>
      )}
    </span>
  );
}

/** The banner image laid over the colour block; if it fails to load the colour block shows. */
export function BannerImage({ url }: { url: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  if (failed === url) return null;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" width={1024} height={320} className="absolute inset-0 size-full object-cover" onError={() => setFailed(url)} />;
}
