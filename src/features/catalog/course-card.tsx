import Link from "next/link";
import { BookOpen } from "lucide-react";
import { RatingStars } from "@/components/rating-stars";
import { formatPaise } from "@/lib/money/format";
import { LEVEL_LABELS, type CourseSummary } from "./types";

/** A steady tint per course, so a list of cards without pictures is still easy to tell apart. */
function hueOf(slug: string): number {
  let h = 0;
  for (const ch of slug) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
}

export function CourseThumb({ slug, className = "" }: { slug: string; className?: string }) {
  const hue = hueOf(slug);
  return (
    <div
      aria-hidden
      className={`grid place-items-center bg-muted text-foreground/70 ${className}`}
      style={{ backgroundImage: `linear-gradient(135deg, hsl(${hue} 70% 88%), hsl(${(hue + 40) % 360} 70% 78%))` }}
    >
      <BookOpen className="size-8 text-neutral-900/70" />
    </div>
  );
}

export function CourseCard({ course }: { course: CourseSummary }) {
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-xl border border-border bg-card transition-shadow focus-within:ring-[3px] focus-within:ring-ring/60 hover:shadow-md">
      <CourseThumb slug={course.slug} className="aspect-video w-full" />
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h3 className="font-display text-base leading-snug font-bold text-balance">
          <Link href={`/courses/${course.slug}`} className="outline-none after:absolute after:inset-0">
            {course.title}
          </Link>
        </h3>
        <p className="text-sm text-muted-foreground">{course.ownerName}</p>
        <p className="text-xs text-muted-foreground">{LEVEL_LABELS[course.level]}</p>
        {course.ratingAvg !== null && <RatingStars value={course.ratingAvg} count={course.ratingCount} />}
        <p className="mt-auto pt-2 font-display text-lg font-extrabold tabular-nums">{formatPaise(course.pricePaise, { free: true })}</p>
      </div>
    </article>
  );
}
