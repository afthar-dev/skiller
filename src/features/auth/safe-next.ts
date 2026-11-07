const FALLBACK = "/home";

/** Only same-origin absolute paths may be used as a post-sign-in destination (open-redirect guard). */
export function safeNext(value: string | null | undefined): string {
  if (!value) return FALLBACK;
  if (!value.startsWith("/")) return FALLBACK;
  if (value.startsWith("//")) return FALLBACK;
  // Backslashes and control characters are treated as slashes by some browsers.
  if (/[\\\u0000-\u001f]/.test(value)) return FALLBACK;
  return value;
}
