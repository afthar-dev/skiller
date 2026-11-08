"use client";

import { useState } from "react";
import { ErrorState } from "@/components/page-states";
import { RatingStars } from "@/components/rating-stars";
import { Button } from "@/components/ui/button";
import { api, unwrap } from "@/lib/api";
import type { Review, ReviewsPage } from "./types";

const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

function ReviewItem({ review }: { review: Review }) {
  return (
    <li className="space-y-2 py-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-semibold">{review.author.displayName}</span>
        <RatingStars value={review.rating} />
        <time dateTime={review.createdAt} className="text-xs text-muted-foreground">
          {dateOf(review.createdAt)}
        </time>
      </div>
      {review.body && <p className="text-sm whitespace-pre-line">{review.body}</p>}
      {review.reply && (
        <div className="rounded-lg bg-muted p-3 text-sm">
          <p className="text-xs font-semibold text-muted-foreground">Reply from the creator</p>
          <p className="mt-1 whitespace-pre-line">{review.reply}</p>
        </div>
      )}
    </li>
  );
}

/** Reviews of a course, newest first. The first page arrives with the server render; more load from the browser with the signed cursor. */
export function ReviewsList({ slug, initial }: { slug: string; initial: ReviewsPage }) {
  const [items, setItems] = useState(initial.items);
  const [cursor, setCursor] = useState(initial.nextCursor);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const { ratingAvg, ratingCount } = initial.summary;

  async function more() {
    if (!cursor || loading) return;
    setLoading(true);
    setError(null);
    try {
      const page = unwrap(await api.GET("/v1/courses/{slug}/reviews", { params: { path: { slug }, query: { cursor } } })) as ReviewsPage;
      setItems((all) => [...all, ...page.items]);
      setCursor(page.nextCursor);
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      {ratingAvg !== null ? (
        <RatingStars value={ratingAvg} count={ratingCount} />
      ) : (
        <p className="text-sm text-muted-foreground">
          {ratingCount === 0 ? "No reviews yet." : "The average rating shows once 3 learners have rated this course."}
        </p>
      )}
      {items.length > 0 && (
        <ul className="mt-2 divide-y divide-border">
          {items.map((r) => (
            <ReviewItem key={r.id} review={r} />
          ))}
        </ul>
      )}
      {error !== null && <ErrorState error={error} onRetry={more} />}
      {cursor && error === null && (
        <Button variant="outline" className="mt-3" onClick={more} disabled={loading}>
          {loading ? "Loading" : "Show more reviews"}
        </Button>
      )}
    </div>
  );
}
