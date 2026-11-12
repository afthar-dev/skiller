"use client";

import { useId } from "react";
import { friendlyMessage } from "@/lib/api";
import { useLinkChoices } from "./queries";
import type { StudioReel } from "./types";

/** "course:<id>", "gig:<id>" or "" for no link. */
export type LinkValue = string;

export const linkValueOf = (reel: Pick<StudioReel, "course" | "gig">): LinkValue => (reel.course ? `course:${reel.course.id}` : reel.gig ? `gig:${reel.gig.id}` : "");

/** The two ids a reel is saved with: one of them set, or both null. */
export function linkIds(value: LinkValue): { linkedCourseId: string | null; linkedGigId: string | null } {
  const [kind, id] = value.split(":");
  return { linkedCourseId: kind === "course" && id ? id : null, linkedGigId: kind === "gig" && id ? id : null };
}

const selectClass =
  "h-11 w-full min-w-0 rounded-md border border-input bg-transparent px-3 text-base shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:h-9 md:text-sm dark:bg-input/30";

/**
 * Choose one of my published courses or live gigs to link from the reel, or none. Only those are offered. A link the reel already has
 * stays selectable even when it is no longer on the list (a course archived since), so opening the editor never drops it silently.
 */
export function LinkPicker({ value, onChange, current, disabled }: { value: LinkValue; onChange: (value: LinkValue) => void; current?: Pick<StudioReel, "course" | "gig">; disabled?: boolean }) {
  const id = useId();
  const choices = useLinkChoices();
  const courses = choices.data?.filter((c) => c.kind === "course") ?? [];
  const gigs = choices.data?.filter((c) => c.kind === "gig") ?? [];
  const keptCourse = current?.course && !courses.some((c) => c.id === current.course!.id) ? current.course : null;
  const keptGig = current?.gig && !gigs.some((g) => g.id === current.gig!.id) ? current.gig : null;

  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-sm font-medium">
        Link to a course or gig <span className="font-normal text-muted-foreground">(optional)</span>
      </label>
      <select id={id} className={selectClass} value={value} disabled={disabled || choices.isPending} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-hint`}>
        <option value="">No link</option>
        {(courses.length > 0 || keptCourse) && (
          <optgroup label="Your published courses">
            {keptCourse && <option value={`course:${keptCourse.id}`}>{keptCourse.title} (current)</option>}
            {courses.map((c) => (
              <option key={c.id} value={`course:${c.id}`}>
                {c.title}
              </option>
            ))}
          </optgroup>
        )}
        {(gigs.length > 0 || keptGig) && (
          <optgroup label="Your live gigs">
            {keptGig && <option value={`gig:${keptGig.id}`}>{keptGig.title} (current)</option>}
            {gigs.map((g) => (
              <option key={g.id} value={`gig:${g.id}`}>
                {g.title}
              </option>
            ))}
          </optgroup>
        )}
      </select>
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {choices.isError ? `Could not load your courses and gigs. ${friendlyMessage(choices.error)}` : choices.isPending ? "Loading your courses and gigs" : "Viewers get a card under the reel that opens it."}
      </p>
    </div>
  );
}
