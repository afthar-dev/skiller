import { clsx } from "clsx";
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}

// Returns the URL only if it's a plain http/https link, else null. Content like
// lesson resource links comes from creators, so a "javascript:" or "data:" URL
// in an href would run in the viewer's session. Everything else is dropped.
export function safeHttpUrl(url) {
  if (typeof url !== "string") return null;
  const trimmed = url.trim();
  try {
    // Resolve against the current origin so a bare path still parses; only the
    // final protocol decides, which is what an <a href> actually navigates to.
    const base =
      typeof window !== "undefined" ? window.location.href : "https://skiller.app";
    const parsed = new URL(trimmed, base);
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.href
      : null;
  } catch {
    return null;
  }
}
