export type UploadState = "idle" | "uploading" | "processing" | "ready" | "failed";

export type UploadSnapshot = {
  state: UploadState;
  /** 0 to 1: the share of the file's bytes sent. 1 once the file is stored. */
  progress: number;
  assetId: string | null;
  /** A sentence for the member, set while `state` is "failed". */
  error: string | null;
  /** Public URLs of the processed asset (images, trailers), once ready. */
  urls: Record<string, string> | null;
};

export const IDLE_UPLOAD: UploadSnapshot = { state: "idle", progress: 0, assetId: null, error: null, urls: null };

type Listener = () => void;

/** Upload state by slot, shaped for `useSyncExternalStore`: a slot's snapshot is a new object whenever it changes and the same one otherwise. */
export class UploadStore {
  private slots = new Map<string, UploadSnapshot>();
  private listeners = new Set<Listener>();

  get = (slot: string): UploadSnapshot => this.slots.get(slot) ?? IDLE_UPLOAD;

  set(slot: string, patch: Partial<UploadSnapshot>): void {
    const current = this.get(slot);
    const next = { ...current, ...patch };
    if (next.state === current.state && next.progress === current.progress && next.assetId === current.assetId && next.error === current.error && next.urls === current.urls) return;
    this.slots.set(slot, next);
    this.emit();
  }

  /** Whether any slot is still sending bytes from this browser (processing happens on the server, so it does not count). */
  hasUploading(): boolean {
    for (const s of this.slots.values()) if (s.state === "uploading") return true;
    return false;
  }

  reset(slot: string): void {
    if (this.slots.delete(slot)) this.emit();
  }

  /** Empties every slot (a session ended: nothing here belongs to whoever is next). */
  resetAll(): void {
    if (this.slots.size === 0) return;
    this.slots.clear();
    this.emit();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private emit() {
    for (const l of [...this.listeners]) l();
  }
}

/**
 * What survives a reload, per file: the asset the API made and the parts storage already has (with their ETags, which finishing needs).
 * Never a signed URL: those are asked for again.
 */
export type StoredUpload = {
  assetId: string;
  partSize: number;
  partCount: number;
  /** One request, no parts to resume (images). */
  single: boolean;
  /** Finished parts: part number to ETag. */
  parts: Record<number, string>;
};

const PREFIX = "skiller.upload.";

/** The same file for the same purpose gets the same key, so choosing it again after a reload finds its upload. */
export function uploadFingerprint(file: File, purpose: string, orgId?: string): string {
  return `${PREFIX}${purpose}|${orgId ?? ""}|${file.name}|${file.size}|${file.lastModified}`;
}

function storage(): Storage | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
}

export const savedUploads = {
  load(fingerprint: string): StoredUpload | null {
    try {
      const raw = storage()?.getItem(fingerprint);
      if (!raw) return null;
      const v = JSON.parse(raw) as Partial<StoredUpload>;
      if (typeof v.assetId !== "string" || typeof v.partSize !== "number" || typeof v.partCount !== "number" || typeof v.parts !== "object" || v.parts === null) return null;
      return { assetId: v.assetId, partSize: v.partSize, partCount: v.partCount, single: v.single === true, parts: v.parts };
    } catch {
      return null;
    }
  },
  save(fingerprint: string, value: StoredUpload): void {
    try {
      storage()?.setItem(fingerprint, JSON.stringify(value));
    } catch {
      // Private mode or a full quota: the upload still works, it just cannot resume after a reload.
    }
  },
  clear(fingerprint: string): void {
    try {
      storage()?.removeItem(fingerprint);
    } catch {
      // Nothing stored, nothing to clear.
    }
  },
};
