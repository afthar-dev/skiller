import { GigCard } from "./gig-card";
import type { GigCard as GigCardData } from "./types";

/** A grid of gig cards. Shared by the catalog, its "Load more" and the profile's Gigs tab. */
export function GigGrid({ gigs, className = "" }: { gigs: GigCardData[]; className?: string }) {
  return (
    <ul className={`grid gap-4 sm:grid-cols-2 lg:grid-cols-3 ${className}`}>
      {gigs.map((gig) => (
        <li key={gig.id} className="flex">
          <div className="flex-1">
            <GigCard gig={gig} />
          </div>
        </li>
      ))}
    </ul>
  );
}
