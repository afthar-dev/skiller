"use client";

import { useState } from "react";
import { GigThumb } from "./gig-card";

/** The cover and gallery pictures: one large, the rest as buttons below it. */
export function Gallery({ slug, title, pictures }: { slug: string; title: string; pictures: string[] }) {
  const [index, setIndex] = useState(0);
  if (pictures.length === 0) return <GigThumb slug={slug} title={title} coverUrl={null} className="aspect-[4/3] w-full rounded-xl" />;
  const current = pictures[Math.min(index, pictures.length - 1)];
  return (
    <div className="space-y-2">
      {/* A plain img: the API serves the picture from the media host. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={current} alt={`Picture ${Math.min(index, pictures.length - 1) + 1} of ${pictures.length} for ${title}`} width={1024} height={768} className="aspect-[4/3] w-full rounded-xl bg-muted object-cover" />
      {pictures.length > 1 && (
        <ul className="flex gap-2 overflow-x-auto pb-1" aria-label="Pictures">
          {pictures.map((url, i) => (
            <li key={`${url}-${i}`} className="shrink-0">
              <button
                type="button"
                aria-label={`Show picture ${i + 1}`}
                aria-current={i === index ? "true" : undefined}
                onClick={() => setIndex(i)}
                className={`block overflow-hidden rounded-lg border-2 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60 ${i === index ? "border-foreground" : "border-transparent"}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt="" width={96} height={72} loading="lazy" className="h-14 w-[4.5rem] bg-muted object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
