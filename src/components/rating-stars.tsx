import { Star } from "lucide-react";

/** Five stars, filled to the rounded value. The text alternative carries the exact number. */
export function RatingStars({ value, count, className }: { value: number; count?: number; className?: string }) {
  const filled = Math.round(value);
  const label = `Rated ${value.toFixed(1)} out of 5${count === undefined ? "" : ` by ${count} ${count === 1 ? "learner" : "learners"}`}`;
  return (
    <span className={className ?? "inline-flex items-center gap-1 text-sm"}>
      <span role="img" aria-label={label} className="inline-flex">
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} aria-hidden className={n <= filled ? "size-4 fill-amber-500 text-amber-500" : "size-4 text-muted-foreground/50"} />
        ))}
      </span>
      <span aria-hidden className="font-medium">
        {value.toFixed(1)}
      </span>
      {count !== undefined && (
        <span aria-hidden className="text-muted-foreground">
          ({count})
        </span>
      )}
    </span>
  );
}
