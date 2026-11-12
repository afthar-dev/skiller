"use client";

import Link from "next/link";
import { useId, useState, type ReactNode } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { RatingStars } from "@/components/rating-stars";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStudioCourse } from "@/features/studio-courses";
import { formatPaise } from "@/lib/money/format";
import { cn } from "@/lib/utils";
import { useCourseAnalytics } from "./queries";
import { PRESETS, presetRange, validRange, type DayRange } from "./range";
import { ReviewsPanel } from "./reviews-panel";
import type { CourseAnalytics } from "./types";

const link = "rounded-sm text-link underline underline-offset-4 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60";

const percent = (share: number) => `${Math.round(share * 100)}%`;

/** "1 h 30 min", "12 min", "40 s". Seconds as the API counted them. */
export function watchTime(seconds: number): string {
  if (seconds <= 0) return "None";
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest === 0 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 60)} h ${rest} min`;
}

function Metric({ title, children, note }: { title: string; children: ReactNode; note?: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{title}</p>
      <div className="font-display text-2xl font-bold">{children}</div>
      {note && <div className="text-sm text-muted-foreground">{note}</div>}
    </div>
  );
}

function RangePicker({ active, onChange }: { active: number | "custom" | null; onChange(range: DayRange | null, preset: number | "custom" | null): void }) {
  const fromId = useId();
  const toId = useId();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [problem, setProblem] = useState<string | null>(null);

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label="Range" className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <Button
            key={p.days}
            type="button"
            size="sm"
            variant={active === p.days ? "default" : "outline"}
            aria-pressed={active === p.days}
            onClick={() => {
              setProblem(null);
              onChange(presetRange(p.days), p.days);
            }}
          >
            {p.label}
          </Button>
        ))}
      </div>
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const range = { from, to };
          const bad = validRange(range);
          setProblem(bad);
          if (!bad) onChange(range, "custom");
        }}
      >
        <div className="flex flex-col gap-1">
          <Label htmlFor={fromId}>From</Label>
          <Input id={fromId} type="date" value={from} className="h-11 md:h-9" onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={toId}>To</Label>
          <Input id={toId} type="date" value={to} className="h-11 md:h-9" onChange={(e) => setTo(e.target.value)} />
        </div>
        <Button type="submit" variant="outline" className="h-11 md:h-9">
          Apply
        </Button>
      </form>
      {problem && (
        <p role="alert" className="text-sm text-error">
          {problem}
        </p>
      )}
    </div>
  );
}

function DailyBars({ byDay }: { byDay: CourseAnalytics["enrolments"]["byDay"] }) {
  if (byDay.length === 0) return <p className="text-sm text-muted-foreground">No enrolments in this range.</p>;
  const peak = Math.max(1, ...byDay.map((d) => d.total));
  return (
    <div className="flex flex-col gap-2">
      <div role="img" aria-label={`Enrolments per day, ${byDay.length} days`} className="flex h-24 items-end gap-px">
        {byDay.map((d) => (
          <div key={d.date} title={`${d.date}: ${d.total}`} className="min-w-px flex-1 rounded-t-sm bg-primary" style={{ height: `${Math.max(2, (d.total / peak) * 100)}%` }} />
        ))}
      </div>
      <details className="text-sm">
        <summary className="w-fit cursor-pointer rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60">Show daily numbers</summary>
        <div className="mt-2 max-h-64 overflow-auto">
          <table className="w-full text-left">
            <caption className="sr-only">Enrolments per day</caption>
            <thead>
              <tr className="text-muted-foreground">
                <th scope="col" className="py-1 pr-3 font-medium">Day</th>
                <th scope="col" className="py-1 pr-3 font-medium">Free</th>
                <th scope="col" className="py-1 pr-3 font-medium">Bought</th>
                <th scope="col" className="py-1 pr-3 font-medium">Organization seat</th>
                <th scope="col" className="py-1 font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {byDay.map((d) => (
                <tr key={d.date} className="border-t border-border">
                  <th scope="row" className="py-1 pr-3 font-normal">{d.date}</th>
                  <td className="py-1 pr-3">{d.FREE}</td>
                  <td className="py-1 pr-3">{d.PURCHASE}</td>
                  <td className="py-1 pr-3">{d.ORG_SEAT}</td>
                  <td className="py-1">{d.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

function Lessons({ data }: { data: CourseAnalytics }) {
  if (data.upgradeRequired || !data.lessons) {
    return (
      <div className="rounded-xl border border-border bg-muted/40 p-4 text-sm">
        <p className="font-medium">Drop-off and watch time per lesson are on plans with detailed analytics.</p>
        <p className="mt-1">
          <Link href="/settings/plan" className={link}>
            See plans
          </Link>
        </p>
      </div>
    );
  }
  if (data.lessons.length === 0) return <p className="text-sm text-muted-foreground">This course has no lessons yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table aria-label="Lessons" className="w-full min-w-md text-left text-sm">
        <thead>
          <tr className="text-muted-foreground">
            <th scope="col" className="py-2 pr-3 font-medium">Lesson</th>
            <th scope="col" className="py-2 pr-3 font-medium">Completed</th>
            <th scope="col" className="py-2 pr-3 font-medium">Share of learners</th>
            <th scope="col" className="py-2 font-medium">Watch time</th>
          </tr>
        </thead>
        <tbody>
          {data.lessons.map((l) => (
            <tr key={l.lessonId} className="border-t border-border">
              <th scope="row" className="py-2 pr-3 font-normal">
                {l.title}
              </th>
              <td className="py-2 pr-3">{l.completedCount}</td>
              <td className="py-2 pr-3">{percent(l.completionShare)}</td>
              <td className="py-2">{l.type === "VIDEO" ? watchTime(l.watchSeconds) : "Not a video"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Numbers({ data }: { data: CourseAnalytics }) {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm text-muted-foreground">
        {data.range.from} to {data.range.to}
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Metric title="Enrolments">{data.enrolments.total}</Metric>
        <Metric
          title="Revenue"
          note={
            <>
              Sold <span>{formatPaise(data.revenue.soldPaise)}</span>, refunded <span>{formatPaise(data.revenue.refundedPaise)}</span>
            </>
          }
        >
          {formatPaise(data.revenue.netPaise)}
        </Metric>
        <Metric title="Completion" note={`${data.completedEnrolments} of ${data.activeEnrolments} learners finished`}>
          {percent(data.completionRate)}
        </Metric>
        <Metric title="Rating" note={data.rating.avg === null ? "Shows once 3 learners have rated" : undefined}>
          {data.rating.avg === null ? <span className="text-base font-normal">Not enough ratings</span> : <RatingStars value={data.rating.avg} count={data.rating.count} className="inline-flex items-center gap-2 text-2xl" />}
        </Metric>
      </div>
      <section className="flex flex-col gap-2" aria-labelledby="by-day">
        <h2 id="by-day" className="font-display text-xl font-bold">
          Enrolments by day
        </h2>
        <DailyBars byDay={data.enrolments.byDay} />
      </section>
      <section className="flex flex-col gap-2" aria-labelledby="by-lesson">
        <h2 id="by-lesson" className="font-display text-xl font-bold">
          Lessons
        </h2>
        <Lessons data={data} />
      </section>
    </div>
  );
}

/** Studio analytics of one course: the numbers for a range, then the reviews with reply boxes. */
export function AnalyticsView({ courseId }: { courseId: string }) {
  const course = useStudioCourse(courseId);
  const [range, setRange] = useState<DayRange | null>(null);
  const [preset, setPreset] = useState<number | "custom" | null>(30);
  const analytics = useCourseAnalytics(courseId, range);

  return (
    <div className="flex flex-col gap-6">
      <RangePicker
        active={preset}
        onChange={(next, active) => {
          setRange(next);
          setPreset(active);
        }}
      />
      <div className={cn(analytics.isFetching && !analytics.isPending && "opacity-60 transition-opacity")} aria-busy={analytics.isFetching}>
        {analytics.isPending ? (
          <Loading label="Loading the numbers" />
        ) : analytics.isError ? (
          <ErrorState error={analytics.error} onRetry={() => void analytics.refetch()} />
        ) : analytics.data ? (
          <Numbers data={analytics.data} />
        ) : (
          <Empty title="No numbers yet" />
        )}
      </div>
      <ReviewsPanel slug={course.data?.slug} />
    </div>
  );
}
