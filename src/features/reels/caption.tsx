import Link from "next/link";
import type { ReactNode } from "react";

// The same rule the API parses captions with: a tag is 1 to 50 letters, marks, digits or underscores, not glued to other word characters.
const HASHTAG = /(?<![\p{L}\p{M}\p{N}_#])#([\p{L}\p{M}\p{N}_]{1,50})(?![\p{L}\p{M}\p{N}_])/gu;

/** The caption's text with hashtags as links. Everything else, mentions included, is plain text; nothing is parsed as HTML. */
export function captionParts(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(HASHTAG)) {
    const start = match.index ?? 0;
    if (start > last) parts.push(text.slice(last, start));
    const tag = match[1].toLowerCase().normalize("NFC");
    parts.push(
      <Link key={`${start}-${tag}`} href={`/hashtags/${encodeURIComponent(tag)}`} className="rounded-sm font-semibold underline-offset-2 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">
        #{match[1]}
      </Link>,
    );
    last = start + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** A caption: line breaks kept, hashtags linked to their page. */
export function Caption({ text, className }: { text: string; className?: string }) {
  return <p className={`whitespace-pre-line break-words ${className ?? ""}`}>{captionParts(text)}</p>;
}

/** User text (comments): line breaks kept, shown exactly as written. */
export function PlainText({ text, className }: { text: string; className?: string }) {
  return <p className={`whitespace-pre-line break-words ${className ?? ""}`}>{text}</p>;
}
