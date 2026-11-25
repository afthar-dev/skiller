"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Star } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useSession } from "@/features/auth";
import { useLearnCourse } from "@/features/learn";
import { ApiError, api, friendlyMessage, getAccessToken, unwrap } from "@/lib/api";
import { refreshCoursePage } from "./refresh-course";

export const REVIEW_MAX = 2000;

const mineKey = (slug: string) => ["me", "reviews", slug] as const;

type Mine = { rating: number; body: string | null; reply: string | null; hidden: boolean };

function Editor({ slug, existing }: { slug: string; existing: Mine | null }) {
  const queryClient = useQueryClient();
  const groupId = useId();
  const textId = useId();
  const [rating, setRating] = useState(existing?.rating ?? 0);
  const [body, setBody] = useState(existing?.body ?? "");
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  // UTF-16 units, as the API counts them (an emoji is two): a code-point count would let through text the API refuses.
  const length = body.length;

  const save = useMutation({
    mutationFn: async () =>
      unwrap(await api.PUT("/v1/courses/{slug}/reviews/mine", { params: { path: { slug } }, body: { rating, body: body.trim() ? body.trim() : null } })),
    onSuccess: async (review) => {
      queryClient.setQueryData(mineKey(slug), review);
      // The course page is cached on the server; expire it so the new rating and review show at once. Best effort: the review is already saved.
      try {
        await refreshCoursePage(slug, getAccessToken());
      } catch {
        // The page catches up when the cache window ends.
      }
      setSaved(true);
    },
    onError: (e) => setProblem(friendlyMessage(e)),
  });
  const hasReview = existing !== null || save.isSuccess;

  return (
    <form
      className="mt-6 flex flex-col gap-3 rounded-xl border border-border p-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        if (rating < 1 || rating > 5) return setProblem("Choose a rating from 1 to 5.");
        if (length > REVIEW_MAX) return setProblem(`Keep your review to ${REVIEW_MAX} characters.`);
        setProblem(null);
        if (!save.isPending) save.mutate();
      }}
    >
      <h3 className="font-display text-lg font-bold">{hasReview ? "Your review" : "Review this course"}</h3>
      {existing?.hidden && <p className="text-sm text-muted-foreground">Your review is hidden from the course page for now.</p>}

      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-semibold">Your rating</legend>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer rounded-md p-1.5 has-[:focus-visible]:ring-[3px] has-[:focus-visible]:ring-ring/60">
              <input type="radio" name={groupId} className="sr-only" checked={rating === n} onChange={() => setRating(n)} />
              <span className="sr-only">{n === 1 ? "1 star" : `${n} stars`}</span>
              <Star aria-hidden className={`size-8 ${n <= rating ? "fill-amber-500 text-amber-500" : "text-muted-foreground/50"}`} />
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex flex-col gap-1.5">
        <label htmlFor={textId} className="text-sm font-semibold">
          Your review (optional)
        </label>
        <Textarea id={textId} value={body} onChange={(e) => setBody(e.target.value)} rows={4} aria-invalid={length > REVIEW_MAX} />
        <p className={`text-xs tabular-nums ${length > REVIEW_MAX ? "text-error" : "text-muted-foreground"}`}>
          {length} / {REVIEW_MAX}
        </p>
      </div>

      {existing?.reply && (
        <div className="rounded-lg bg-muted p-3 text-sm">
          <p className="text-xs font-semibold text-muted-foreground">Reply from the creator</p>
          <p className="mt-1 whitespace-pre-line">{existing.reply}</p>
        </div>
      )}

      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
      {saved && <p role="status" className="text-sm">Thanks, your review is saved. It shows on the course page.</p>}
      <Button type="submit" className="h-11 self-start" disabled={save.isPending}>
        {save.isPending ? "Saving" : hasReview ? "Update review" : "Post review"}
      </Button>
    </form>
  );
}

/** Rate and review a course. Only for learners enrolled in it: nothing is shown to visitors, authors or anyone without access. */
export function ReviewForm({ slug }: { slug: string }) {
  const { status, error: sessionError, retry } = useSession();
  const signedIn = status === "signedIn";
  const course = useLearnCourse(slug, { enabled: signedIn });
  const enrolled = signedIn && course.data?.access === "ENROLLED";
  const mine = useQuery({
    queryKey: mineKey(slug),
    enabled: enrolled,
    queryFn: async (): Promise<Mine | null> => {
      try {
        return unwrap(await api.GET("/v1/courses/{slug}/reviews/mine", { params: { path: { slug } } }));
      } catch (e) {
        if (e instanceof ApiError && e.status === 404) return null;
        throw e;
      }
    },
  });

  if (status === "loading" && sessionError) {
    return (
      <div className="mt-6 flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(sessionError)}
        </p>
        <Button type="button" variant="outline" onClick={() => void retry()}>
          Try again
        </Button>
      </div>
    );
  }
  if (!enrolled || mine.isPending) return null;
  if (mine.isError) {
    return (
      <p role="alert" className="mt-6 text-sm text-error">
        {friendlyMessage(mine.error)}
      </p>
    );
  }
  return <Editor key="form" slug={slug} existing={mine.data} />;
}
