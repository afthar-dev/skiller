"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useUpload, type UseUploadOptions } from "@/lib/upload";

export type UploadFieldProps = Omit<UseUploadOptions, "slot"> & {
  /** Called once per finished upload, when the API reports the asset READY. */
  onReady(assetId: string, urls: Record<string, string> | null): void;
  label?: string;
  /** Names the upload so that leaving this screen and coming back shows the one still running. */
  slot?: string;
  hint?: string;
};

/** Pick a file, watch it go up, wait for processing. The upload keeps running if the member leaves the page. */
export function UploadField({ onReady, label = "Choose a file", hint, slot, ...options }: UploadFieldProps) {
  const upload = useUpload({ ...options, slot });
  const inputId = useId();
  const reported = useRef<string | null>(null);
  const percent = Math.round(upload.progress * 100);

  useEffect(() => {
    if (upload.state !== "ready" || !upload.assetId || reported.current === upload.assetId) return;
    reported.current = upload.assetId;
    onReady(upload.assetId, upload.urls);
  }, [upload.state, upload.assetId, upload.urls, onReady]);

  return (
    <div className="flex flex-col gap-2">
      {(upload.state === "idle" || upload.state === "failed") && (
        <>
          <label htmlFor={inputId} className="text-sm font-medium">
            {label}
          </label>
          <Input
            id={inputId}
            type="file"
            accept={options.accept}
            aria-describedby={hint ? `${inputId}-hint` : undefined}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) upload.start(file);
            }}
          />
          {hint && (
            <p id={`${inputId}-hint`} className="text-sm text-muted-foreground">
              {hint}
            </p>
          )}
        </>
      )}

      {upload.state === "uploading" && (
        <div className="flex flex-col gap-2">
          <div
            role="progressbar"
            aria-label="Upload progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-2 w-full overflow-hidden rounded-full bg-muted"
          >
            <div className="h-full bg-primary transition-[width]" style={{ width: `${percent}%` }} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground" aria-hidden>
              Uploading {percent}%
            </p>
            <Button type="button" variant="outline" size="sm" onClick={upload.cancel}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {upload.state === "processing" && (
        <p role="status" className="text-sm text-muted-foreground">
          Uploaded. Processing your file, this can take a few minutes. You can keep working.
        </p>
      )}

      {upload.state === "ready" && (
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-sm">
            Your file is ready.
          </p>
          <Button type="button" variant="outline" size="sm" onClick={upload.reset}>
            Replace
          </Button>
        </div>
      )}

      {upload.error && (
        <p role="alert" className="text-sm text-error">
          {upload.error}
        </p>
      )}
    </div>
  );
}
