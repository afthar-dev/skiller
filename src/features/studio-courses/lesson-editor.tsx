"use client";

import { useCallback, useState } from "react";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { UploadField } from "@/components/upload-field";
import { IDLE, SaveBadge, type SaveState } from "./controls";
import { markdownIssues, studioErrorText, type MarkdownIssue } from "./helpers";
import { QuizEditor } from "./quiz-editor";
import { useUpdateLesson } from "./queries";
import { TextSave } from "./text-save";
import type { Lesson, LessonPatch, StudioCourse } from "./types";

const VIDEO_TYPES = "video/mp4,video/quicktime,video/webm";
const RESOURCE_TYPES = "application/pdf,application/zip,application/x-zip-compressed,.pdf,.zip";
const GB = 1024 * 1024 * 1024;

const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;

/** Saves one lesson field at a time, with the outcome beside it. */
function useLessonFields(courseId: string, lessonId: string) {
  const update = useUpdateLesson(courseId);
  const [states, setStates] = useState<Record<string, SaveState>>({});
  const [issues, setIssues] = useState<Record<string, MarkdownIssue[]>>({});
  const mutate = update.mutateAsync;
  const save = useCallback(
    async (field: string, patch: LessonPatch) => {
      setStates((s) => ({ ...s, [field]: { status: "saving" } }));
      setIssues((s) => ({ ...s, [field]: [] }));
      try {
        await mutate({ lessonId, patch });
        setStates((s) => ({ ...s, [field]: { status: "saved" } }));
      } catch (e) {
        const found = markdownIssues(e);
        if (found) setIssues((s) => ({ ...s, [field]: found }));
        setStates((s) => ({ ...s, [field]: { status: "error", message: studioErrorText(e) } }));
      }
    },
    [mutate, lessonId],
  );
  const fail = useCallback((field: string, message: string) => setStates((s) => ({ ...s, [field]: { status: "error", message } })), []);
  return { save, fail, state: (f: string): SaveState => states[f] ?? IDLE, issues: (f: string): MarkdownIssue[] => issues[f] ?? [] };
}

/** The editor for one lesson, by kind. Media is attached only when the API reports the upload READY: the upload engine calls back at that moment and no earlier, whether or not this editor is still open. */
export function LessonEditor({ course, lesson, readOnly }: { course: StudioCourse; lesson: Lesson; readOnly: boolean }) {
  const fields = useLessonFields(course.id, lesson.id);
  const orgId = course.ownerType === "ORG" ? course.ownerId : undefined;

  return (
    <fieldset disabled={readOnly} className="flex min-w-0 flex-col gap-4">
      <legend className="sr-only">Edit lesson {lesson.title}</legend>
      <TextSave
        label="Lesson title"
        value={lesson.title}
        maxLength={160}
        state={fields.state("title")}
        onCommit={(text) => {
          const title = text.trim();
          if (!title) fields.fail("title", "A lesson needs a title.");
          else void fields.save("title", { title });
        }}
      />
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`required-${lesson.id}`} className="flex flex-col items-start gap-0.5">
          Required for completion
          <span className="text-sm font-normal text-muted-foreground">Learners finish the course by completing the required lessons.</span>
        </Label>
        <div className="flex items-center gap-2">
          <SaveBadge state={fields.state("isRequired")} />
          <Switch id={`required-${lesson.id}`} checked={lesson.isRequired} onCheckedChange={(v) => void fields.save("isRequired", { isRequired: v })} />
        </div>
      </div>

      {lesson.type === "VIDEO" && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Video</p>
            <SaveBadge state={fields.state("videoAssetId")} />
          </div>
          <p className="text-sm text-muted-foreground">{lesson.videoAssetId ? `A video is attached${lesson.durationSec ? `, ${clock(lesson.durationSec)} long` : ""}.` : "No video yet."}</p>
          {!readOnly && (
            <UploadField
              purpose="course_lesson"
              slot={`lesson-${lesson.id}-video`}
              orgId={orgId}
              accept={VIDEO_TYPES}
              maxBytes={5 * GB}
              label={lesson.videoAssetId ? "Replace video" : "Upload video"}
              hint="MP4, MOV or WebM, up to 5 GB. Keep this tab open while it uploads. You can move around Skiller meanwhile, and the video is added to this lesson once it is ready."
              onReady={(assetId) => fields.save("videoAssetId", { videoAssetId: assetId })}
            />
          )}
        </div>
      )}

      {lesson.type === "RESOURCE" && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">File</p>
            <SaveBadge state={fields.state("resourceAssetId")} />
          </div>
          <p className="text-sm text-muted-foreground">{lesson.resourceAssetId ? "A file is attached." : "No file yet."}</p>
          {!readOnly && (
            <UploadField
              purpose="course_resource"
              slot={`lesson-${lesson.id}-resource`}
              orgId={orgId}
              accept={RESOURCE_TYPES}
              maxBytes={100 * 1024 * 1024}
              label={lesson.resourceAssetId ? "Replace file" : "Upload file"}
              hint="PDF or ZIP, up to 100 MB."
              onReady={(assetId) => fields.save("resourceAssetId", { resourceAssetId: assetId })}
            />
          )}
        </div>
      )}

      {lesson.type === "ARTICLE" && (
        <TextSave
          label="Article"
          value={lesson.articleBody ?? ""}
          multiline
          markdown
          rows={12}
          maxLength={50000}
          hint="Markdown. Raw HTML and unusual links are not allowed."
          state={fields.state("articleBody")}
          issues={fields.issues("articleBody")}
          onCommit={(text) => void fields.save("articleBody", { articleBody: text })}
        />
      )}

      {lesson.type === "QUIZ" && <QuizEditor courseId={course.id} lessonId={lesson.id} readOnly={readOnly} />}
    </fieldset>
  );
}
