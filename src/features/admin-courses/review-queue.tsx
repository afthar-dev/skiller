"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminPage, DataTable, formatDateTime, useUrlFilters, type Column } from "@/features/admin-kit";
import { formatPaise } from "@/lib/money/format";
import { CoursePreview } from "./course-preview";
import { useReviewQueue, type ReviewCourse } from "./queries";

/**
 * `/admin/courses/review`: courses waiting for a decision, longest waiting first. Opening one (or any course by its slug, for a flag) shows
 * it above the list; the open course and lesson are in the url, so the view can be shared.
 */
export function ReviewQueue() {
  const url = useUrlFilters(["course", "lesson"] as const);
  const queue = useReviewQueue(url.cursor);
  const [notice, setNotice] = useState<string | null>(null);
  const slug = url.values.course;
  const queued = queue.data?.items.find((c) => c.slug === slug);

  const columns: Column<ReviewCourse>[] = [
    {
      id: "course",
      header: "Course",
      cell: (c) => (
        <div className="flex min-w-0 flex-col">
          <span className="font-medium break-words">{c.title}</span>
          <span className="text-xs text-muted-foreground">/{c.slug}</span>
        </div>
      ),
    },
    { id: "author", header: "Author", cell: (c) => `${c.ownerType === "ORG" ? "Organization" : "Member"} ${c.ownerId}` },
    { id: "price", header: "Price", cell: (c) => formatPaise(c.pricePaise, { free: true }) },
    { id: "submitted", header: "Waiting since", cell: (c) => formatDateTime(c.submittedAt) },
    {
      id: "open",
      header: "Review",
      cell: (c) => (
        <Button variant="outline" size="sm" aria-label={`Open ${c.title}`} onClick={() => url.set({ course: c.slug, lesson: "" }, { keepCursor: true })}>
          Open
        </Button>
      ),
    },
  ];

  return (
    <AdminPage title="Course review" description="Read the course as a learner would, then approve it or send it back with a reason. Look a published course up by its address to flag it.">
      {notice && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
          {notice}
        </p>
      )}
      <form
        key={slug}
        role="search"
        aria-label="Open a course by its address"
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          const value = String(new FormData(e.currentTarget).get("slug") ?? "").trim().replace(/^\/+/, "");
          if (value) url.set({ course: value, lesson: "" }, { keepCursor: true });
        }}
      >
        <div className="flex flex-col gap-1">
          <label htmlFor="course-slug" className="text-sm font-medium">
            Course address
          </label>
          <Input id="course-slug" name="slug" defaultValue={slug} placeholder="intro-to-motion" className="w-64" maxLength={120} />
        </div>
        <Button type="submit" variant="outline">
          Open
        </Button>
      </form>

      {slug && (
        <CoursePreview
          key={slug}
          slug={slug}
          queued={queued}
          lessonId={url.values.lesson}
          onLesson={(id) => url.set({ lesson: id }, { keepCursor: true })}
          onClose={() => url.set({ course: "", lesson: "" }, { keepCursor: true })}
          onDecided={(message, leavesQueue) => {
            setNotice(message);
            if (leavesQueue) url.set({ course: "", lesson: "" }, { keepCursor: true });
          }}
        />
      )}

      <DataTable
        label="Courses in review"
        columns={columns}
        rowKey={(c) => c.id}
        query={queue}
        cursor={url.cursor}
        onCursor={url.setCursor}
        empty={{ title: "Nothing to review", hint: "Courses show here when their authors submit them." }}
      />
    </AdminPage>
  );
}
