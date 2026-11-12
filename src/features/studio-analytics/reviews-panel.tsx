"use client";

import { useId, useState } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { RatingStars } from "@/components/rating-stars";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ApiError, friendlyMessage } from "@/lib/api";
import { useCourseReviews, useReplyToReview } from "./queries";
import type { CourseReview } from "./types";

const REPLY_MAX = 2000;
const dateOf = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

function ReplyForm({ slug, review, onDone }: { slug: string; review: CourseReview; onDone(): void }) {
  const id = useId();
  const reply = useReplyToReview(slug);
  const [text, setText] = useState(review.reply ?? "");

  return (
    <form
      className="mt-2 flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        reply.mutate({ id: review.id, body: text.trim() }, { onSuccess: onDone });
      }}
    >
      <Label htmlFor={id}>Your reply</Label>
      <Textarea id={id} value={text} maxLength={REPLY_MAX} rows={3} onChange={(e) => setText(e.target.value)} />
      {reply.isError && (
        <p role="alert" className="text-sm text-error">
          Not saved. {friendlyMessage(reply.error)}
        </p>
      )}
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={reply.isPending || text.trim() === ""}>
          {reply.isPending ? "Saving" : "Save reply"}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

function ReviewItem({ slug, review }: { slug: string; review: CourseReview }) {
  const [editing, setEditing] = useState(false);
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
      {review.reply && !editing && (
        <div className="rounded-lg bg-muted p-3 text-sm">
          <p className="text-xs font-semibold text-muted-foreground">Your reply</p>
          <p className="mt-1 whitespace-pre-line">{review.reply}</p>
        </div>
      )}
      {editing ? (
        <ReplyForm slug={slug} review={review} onDone={() => setEditing(false)} />
      ) : (
        <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)}>
          {review.reply ? "Edit reply" : "Reply"}
        </Button>
      )}
    </li>
  );
}

/** The course's reviews with a reply box on each. Only a published course has public reviews. */
export function ReviewsPanel({ slug }: { slug: string | undefined }) {
  const reviews = useCourseReviews(slug);
  const items = reviews.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <section aria-labelledby="reviews-heading" className="flex flex-col gap-2">
      <h2 id="reviews-heading" className="font-display text-xl font-bold">
        Reviews
      </h2>
      {reviews.isPending ? (
        <Loading label="Loading reviews" />
      ) : reviews.isError ? (
        reviews.error instanceof ApiError && reviews.error.status === 404 ? (
          <Empty title="No reviews yet" hint="Reviews appear once the course is published and learners rate it." />
        ) : (
          <ErrorState error={reviews.error} onRetry={() => void reviews.refetch()} />
        )
      ) : items.length === 0 ? (
        <Empty title="No reviews yet" hint="Learners can review once they are enrolled." />
      ) : (
        <>
          <ul className="divide-y divide-border">
            {items.map((r) => (
              <ReviewItem key={r.id} slug={slug as string} review={r} />
            ))}
          </ul>
          {reviews.hasNextPage && (
            <Button type="button" variant="outline" className="self-start" disabled={reviews.isFetchingNextPage} onClick={() => void reviews.fetchNextPage()}>
              {reviews.isFetchingNextPage ? "Loading" : "Show more reviews"}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
