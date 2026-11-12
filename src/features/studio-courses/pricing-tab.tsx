"use client";

import { useId, useState, type FormEvent } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatPaise } from "@/lib/money/format";
import { isLocked, paiseToRupees, rupeesToPaise, studioErrorText } from "./helpers";
import { useStudioCourse, useUpdateCourse } from "./queries";
import type { StudioCourse } from "./types";

export function PricingTab({ courseId }: { courseId: string }) {
  const course = useStudioCourse(courseId);
  if (course.isPending) return <Loading label="Loading the course" />;
  if (course.isError) return <ErrorState error={course.error} onRetry={() => void course.refetch()} />;
  if (!course.data) return <Empty title="Course not found" />;
  return <PricingForm course={course.data} />;
}

function PricingForm({ course }: { course: StudioCourse }) {
  const update = useUpdateCourse(course.id);
  const id = useId();
  const [text, setText] = useState(paiseToRupees(course.pricePaise));
  const [message, setMessage] = useState<{ kind: "saved" | "error"; text: string } | null>(null);
  const locked = isLocked(course);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const paise = rupeesToPaise(text);
    if (paise === null) {
      setMessage({ kind: "error", text: "Enter the price in rupees, for example 499 or 499.50. Enter 0 for a free course." });
      return;
    }
    setMessage(null);
    try {
      const saved = await update.mutateAsync({ pricePaise: paise });
      setText(paiseToRupees(saved.pricePaise));
      setMessage({ kind: "saved", text: "Price saved" });
    } catch (e) {
      setMessage({ kind: "error", text: studioErrorText(e) });
    }
  }

  return (
    <form onSubmit={onSubmit} className="flex max-w-md flex-col gap-4" noValidate>
      <div>
        <p className="text-sm text-muted-foreground">Current price</p>
        <p className="font-display text-2xl font-bold">{formatPaise(course.pricePaise, { free: true })}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={id}>Price in rupees</Label>
        <Input id={id} inputMode="decimal" value={text} disabled={locked} aria-describedby={`${id}-hint`} className="h-11 text-base md:h-9" onChange={(e) => setText(e.target.value)} />
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          Enter 0 for a free course. Taxes and fees are worked out at checkout and shown in your earnings.
        </p>
      </div>
      {!locked && (
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? "Saving" : "Save price"}
          </Button>
          {message?.kind === "saved" && (
            <span role="status" className="text-sm text-muted-foreground">
              {message.text}
            </span>
          )}
        </div>
      )}
      {message?.kind === "error" && (
        <p role="alert" className="text-sm text-error">
          Not saved. {message.text}
        </p>
      )}
    </form>
  );
}
