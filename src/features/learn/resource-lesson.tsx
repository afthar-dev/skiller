"use client";

import { Download } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { friendlyMessage } from "@/lib/api";
import { CompleteButton } from "./complete-button";
import { useLesson } from "./queries";
import type { LessonContent } from "./types";

/** Opens a signed URL in a new tab; if the browser blocks the pop-up, goes there in this tab. */
function open(url: string) {
  if (!window.open(url, "_blank", "noopener")) window.location.assign(url);
}

/** A downloadable file. The link in the lesson lasts 5 minutes, so a stale one is replaced by a fresh read of the lesson first. */
export function ResourceLesson({ lesson }: { lesson: LessonContent }) {
  const fresh = useLesson(lesson.id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const resource = lesson.resource;

  async function download() {
    if (!resource) return;
    setError(null);
    let url = resource.url;
    if (Date.parse(resource.expiresAt) - Date.now() < 30_000) {
      setBusy(true);
      try {
        const latest = (await fresh.refetch()).data?.resource;
        if (!latest) throw new Error("no link");
        url = latest.url;
      } catch (e) {
        setError(e);
        setBusy(false);
        return;
      }
      setBusy(false);
    }
    open(url);
  }

  return (
    <div className="flex flex-col gap-6">
      {resource ? (
        <div className="flex flex-col items-start gap-3 rounded-xl border border-border p-4">
          <p className="min-w-0 text-sm break-all">{resource.filename ?? lesson.title}</p>
          <Button variant="outline" className="h-11" disabled={busy} onClick={() => void download()}>
            <Download aria-hidden />
            {busy ? "Preparing" : "Download"}
          </Button>
          {error !== null && (
            <p role="alert" className="text-sm text-error">
              {friendlyMessage(error)}
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">This lesson has no file yet.</p>
      )}
      <CompleteButton lesson={lesson} />
    </div>
  );
}
