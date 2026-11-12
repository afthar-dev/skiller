"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Input } from "@/components/ui/input";

/** The reel search field: a search is a navigation to the same page with `q`, so it can be shared and the back button works. */
export function ReelSearchBox({ q }: { q: string }) {
  const router = useRouter();
  const [text, setText] = useState(q);
  return (
    <form
      role="search"
      className="relative"
      onSubmit={(e) => {
        e.preventDefault();
        const next = text.trim();
        router.push(next ? `/search/reels?q=${encodeURIComponent(next)}` : "/search/reels");
      }}
    >
      <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input name="q" type="search" aria-label="Search reels" placeholder="Search reels" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} className="h-11 pl-9" />
    </form>
  );
}
