"use client";

import { useId } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Label } from "@/components/ui/label";
import { UploadField } from "@/components/upload-field";
import { useAssetImage } from "@/features/profile";
import { Select, SaveBadge } from "./controls";
import { isLocked } from "./helpers";
import { useCategories, useStudioCourse } from "./queries";
import { TextSave } from "./text-save";
import type { StudioCourse } from "./types";
import { useCourseFields } from "./use-course-fields";

export const LEVELS: { value: StudioCourse["level"]; label: string }[] = [
  { value: "ALL", label: "All levels" },
  { value: "BEGINNER", label: "Beginner" },
  { value: "INTERMEDIATE", label: "Intermediate" },
  { value: "ADVANCED", label: "Advanced" },
];

export const LANGUAGES: { value: string; label: string }[] = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "ta", label: "Tamil" },
  { value: "te", label: "Telugu" },
  { value: "bn", label: "Bengali" },
  { value: "mr", label: "Marathi" },
  { value: "gu", label: "Gujarati" },
  { value: "kn", label: "Kannada" },
  { value: "ml", label: "Malayalam" },
  { value: "pa", label: "Punjabi" },
  { value: "ur", label: "Urdu" },
  { value: "or", label: "Odia" },
  { value: "as", label: "Assamese" },
  { value: "fr", label: "French" },
  { value: "de", label: "German" },
  { value: "es", label: "Spanish" },
  { value: "ar", label: "Arabic" },
  { value: "zh", label: "Chinese" },
  { value: "ja", label: "Japanese" },
];

const IMAGE_TYPES = "image/jpeg,image/png,image/webp";
const VIDEO_TYPES = "video/mp4,video/quicktime,video/webm";
const GB = 1024 * 1024 * 1024;

const parseTags = (text: string) => [...new Set(text.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))];

export function DetailsTab({ courseId }: { courseId: string }) {
  const course = useStudioCourse(courseId);
  if (course.isPending) return <Loading label="Loading the course" />;
  if (course.isError) return <ErrorState error={course.error} onRetry={() => void course.refetch()} />;
  if (!course.data) return <Empty title="Course not found" />;
  return <DetailsForm course={course.data} />;
}

function DetailsForm({ course }: { course: StudioCourse }) {
  const fields = useCourseFields(course.id);
  const categories = useCategories();
  const locked = isLocked(course);
  const catId = useId();
  const levelId = useId();
  const langId = useId();
  const orgId = course.ownerType === "ORG" ? course.ownerId : undefined;
  const thumbnail = useAssetImage(course.thumbnailAssetId, "1024");

  return (
    <fieldset disabled={locked} className="flex min-w-0 flex-col gap-5 disabled:opacity-90">
      <legend className="sr-only">Course details</legend>
      <TextSave
        label="Title"
        value={course.title}
        maxLength={120}
        state={fields.state("title")}
        onCommit={(text) => {
          const title = text.trim();
          if (title.length < 3) fields.fail("title", "A title needs at least 3 characters.");
          else void fields.save("title", { title });
        }}
      />
      <TextSave
        label="Subtitle"
        value={course.subtitle ?? ""}
        maxLength={200}
        state={fields.state("subtitle")}
        onCommit={(text) => void fields.save("subtitle", { subtitle: text.trim() || null })}
      />
      <TextSave
        label="Description"
        value={course.description}
        multiline
        markdown
        rows={10}
        maxLength={10000}
        hint="Markdown. Raw HTML and unusual links are not allowed."
        state={fields.state("description")}
        issues={fields.issues("description")}
        onCommit={(text) => void fields.save("description", { description: text })}
      />

      <div className="grid gap-5 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={catId}>Category</Label>
            <SaveBadge state={fields.state("categoryId")} />
          </div>
          <Select id={catId} value={course.categoryId} onChange={(e) => void fields.save("categoryId", { categoryId: e.target.value })}>
            {categories.data?.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
            {categories.data && !categories.data.some((c) => c.id === course.categoryId) && <option value={course.categoryId}>Current category</option>}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={levelId}>Level</Label>
            <SaveBadge state={fields.state("level")} />
          </div>
          <Select id={levelId} value={course.level} onChange={(e) => void fields.save("level", { level: e.target.value as StudioCourse["level"] })}>
            {LEVELS.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={langId}>Language</Label>
            <SaveBadge state={fields.state("language")} />
          </div>
          <Select id={langId} value={course.language} onChange={(e) => void fields.save("language", { language: e.target.value as never })}>
            {LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>
                {l.label}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <TextSave
        label="Tags"
        value={course.tags.join(", ")}
        hint="Up to 10, separated by commas."
        state={fields.state("tags")}
        onCommit={(text) => {
          const tags = parseTags(text);
          if (tags.length > 10) fields.fail("tags", "Use at most 10 tags.");
          else void fields.save("tags", { tags });
        }}
      />

      <section aria-labelledby={`${catId}-media`} className="flex flex-col gap-5 border-t border-border pt-5">
        <h2 id={`${catId}-media`} className="font-display text-lg font-bold">
          Thumbnail and trailer
        </h2>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Thumbnail</p>
            <SaveBadge state={fields.state("thumbnailAssetId")} />
          </div>
          {thumbnail && (
            // The API serves a sized webp from the media host, so next/image's optimiser adds nothing.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumbnail} alt="Current thumbnail" width={1024} height={576} className="aspect-video w-full max-w-sm rounded-md bg-muted object-cover" />
          )}
          {!thumbnail && course.thumbnailAssetId && <p className="text-sm text-muted-foreground">A thumbnail is set.</p>}
          {!locked && (
            <UploadField
              purpose="thumbnail"
              slot={`course-${course.id}-thumbnail`}
              orgId={orgId}
              accept={IMAGE_TYPES}
              maxBytes={10 * 1024 * 1024}
              label={course.thumbnailAssetId ? "Replace thumbnail" : "Upload thumbnail"}
              hint="JPEG, PNG or WebP, up to 10 MB. A 16:9 picture fits best."
              onReady={(assetId) => void fields.save("thumbnailAssetId", { thumbnailAssetId: assetId })}
            />
          )}
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Trailer</p>
            <SaveBadge state={fields.state("promoVideoAssetId")} />
          </div>
          {course.promoVideoAssetId && <p className="text-sm text-muted-foreground">A trailer is set.</p>}
          {!locked && (
            <UploadField
              purpose="course_promo"
              slot={`course-${course.id}-promo`}
              orgId={orgId}
              accept={VIDEO_TYPES}
              maxBytes={GB / 2}
              label={course.promoVideoAssetId ? "Replace trailer" : "Upload trailer"}
              hint="MP4, MOV or WebM, up to 5 minutes and 500 MB. Optional."
              onReady={(assetId) => void fields.save("promoVideoAssetId", { promoVideoAssetId: assetId })}
            />
          )}
        </div>
      </section>
    </fieldset>
  );
}
