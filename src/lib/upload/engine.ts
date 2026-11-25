import { api, ApiError, friendlyMessage, unwrap } from "@/lib/api";
import type { paths } from "@/lib/api";
import { savedUploads, UploadStore, uploadFingerprint, type StoredUpload, type UploadSnapshot } from "./store";

type CreateBody = paths["/v1/media/uploads"]["post"]["requestBody"]["content"]["application/json"];
/** The purposes `POST /v1/media/uploads` accepts. */
export type UploadPurpose = CreateBody["purpose"];

export type UploadRequest = {
  purpose: UploadPurpose;
  /** Upload for an organization's course (counts against its storage). */
  orgId?: string;
  /** Same format as the `accept` attribute of a file input: "image/*", "video/mp4,video/webm", ".pdf". */
  accept?: string;
  /** Checked before anything is sent; the API checks again with its own limit. */
  maxBytes?: number;
};

export type EngineOptions = {
  /** Parts sent at once. */
  concurrency?: number;
  /** Extra tries for a part that failed (so a part is sent up to retries + 1 times). */
  retries?: number;
  /** Wait before try number `attempt` (1 = the first retry). */
  backoffMs?: (attempt: number) => number;
  /** How often an uploaded asset is asked about while the API processes it. */
  pollMs?: number;
};

const MAX_RESIGN = 1000;

/** What to do with a finished upload, e.g. attach it to a lesson. Runs once, from the engine, whether or not the screen that started it is still open. */
export type OnReady = (assetId: string, urls: Record<string, string> | null) => unknown;

/** A failure with a sentence that is already fit for the member. */
class UploadError extends Error {}
const aborted = () => new DOMException("Upload cancelled", "AbortError");

const MB = 1024 * 1024;
const sizeText = (bytes: number) => (bytes >= 1024 * MB ? `${(bytes / (1024 * MB)).toFixed(1).replace(/\.0$/, "")} GB` : `${Math.max(1, Math.floor(bytes / MB))} MB`);

/** Whether `file` matches an `accept` list (extensions, `type/*`, exact types). An empty list accepts anything. */
export function acceptsFile(file: Pick<File, "name" | "type">, accept?: string): boolean {
  const tokens = (accept ?? "").split(",").map((t) => t.trim().toLowerCase()).filter(Boolean);
  if (tokens.length === 0) return true;
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return tokens.some((t) => (t.startsWith(".") ? name.endsWith(t) : t.endsWith("/*") ? type.startsWith(t.slice(0, -1)) : type === t));
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(aborted());
    const onAbort = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

type PutResult = { status: number; etag: string | null };

/** One PUT of `body`. Resolves with the status (0 when the network failed) and the ETag header; rejects only when aborted. */
function putPart(args: { url: string; body: Blob; headers: Record<string, string>; signal: AbortSignal; onProgress(loaded: number): void }): Promise<PutResult> {
  return new Promise((resolve, reject) => {
    const { url, body, headers, signal, onProgress } = args;
    if (signal.aborted) return reject(aborted());
    const xhr = new XMLHttpRequest();
    const onAbort = () => xhr.abort();
    const done = () => signal.removeEventListener("abort", onAbort);
    xhr.open("PUT", url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      done();
      resolve({ status: xhr.status, etag: xhr.getResponseHeader("ETag") });
    };
    xhr.onerror = xhr.ontimeout = () => {
      done();
      resolve({ status: 0, etag: null });
    };
    xhr.onabort = () => {
      done();
      reject(aborted());
    };
    signal.addEventListener("abort", onAbort, { once: true });
    xhr.send(body);
  });
}

type Session = {
  assetId: string;
  partSize: number;
  partCount: number;
  single: boolean;
  headers: Record<string, string>;
  /** Current signed URL per part. Never stored. */
  urls: Map<number, string>;
  /** ETag of every part storage has (an empty string for a single PUT). */
  etags: Map<number, string>;
  resigning?: Promise<void>;
};

type Opened = { kind: "session"; session: Session } | { kind: "known"; assetId: string; asset: AssetState };
type AssetState = { status?: string; urls?: Record<string, string> | null };

/**
 * Runs uploads outside of React: it keeps going while screens come and go. Each upload sits in a named slot; `store` says how it is doing.
 * Big files go in 10 MB parts, three at a time. A part that fails is tried again (3 times), an expired URL is asked for again once, and what
 * storage already has is remembered in `sessionStorage` so choosing the same file after a reload sends only what is missing.
 */
export class UploadEngine {
  readonly store = new UploadStore();
  private jobs = new Map<string, AbortController>();
  /** Slots whose upload is being completed: that request cannot be taken back, so a cancel has to wait for the outcome. */
  private completing = new Set<string>();
  /** The stored-upload key of the file each slot is sending, so a cancel can forget it. */
  private fingerprints = new Map<string, string>();
  private concurrency: number;
  private retries: number;
  private backoffMs: (attempt: number) => number;
  private pollMs: number;

  constructor(options: EngineOptions = {}) {
    this.concurrency = options.concurrency ?? 3;
    this.retries = options.retries ?? 3;
    this.backoffMs = options.backoffMs ?? ((attempt) => 500 * 2 ** (attempt - 1));
    this.pollMs = options.pollMs ?? 3000;
  }

  /**
   * Starts (or resumes) an upload in `slot`; a running upload in the same slot is stopped first. Resolves when this upload has ended, stopped or been
   * cancelled. `onReady` runs once when the API reports the asset READY; the slot is then emptied, so nothing attaches the same asset twice.
   */
  start(slot: string, file: File, request: UploadRequest, onReady?: OnReady): Promise<void> {
    this.jobs.get(slot)?.abort();
    const ctl = new AbortController();
    this.jobs.set(slot, ctl);
    return this.run(slot, file, request, ctl, onReady).finally(() => {
      if (this.jobs.get(slot) === ctl) this.jobs.delete(slot);
    });
  }

  /**
   * Stops every part in flight, returns the slot to idle and tells the API to drop the unfinished upload (it counts against the cap on
   * pending uploads until it expires). The upload is gone, so choosing the same file again starts a new one. A finished upload is left alone.
   */
  cancel(slot: string): void {
    // Completing cannot be undone from here (the API may already have claimed the upload): let it run, the asset gets attached as usual.
    if (this.completing.has(slot)) return;
    const ctl = this.jobs.get(slot);
    const { state, assetId } = this.store.get(slot);
    const fingerprint = this.fingerprints.get(slot);
    ctl?.abort();
    this.jobs.delete(slot);
    this.fingerprints.delete(slot);
    this.store.reset(slot);
    if (ctl && state === "uploading") {
      if (fingerprint) savedUploads.clear(fingerprint);
      if (assetId) void this.discard(assetId);
    }
  }

  /** Best effort: if it fails, the upload expires on its own. */
  private async discard(assetId: string): Promise<void> {
    try {
      await api.DELETE("/v1/media/uploads/{id}", { params: { path: { id: assetId } } });
    } catch {
      // Left to expire.
    }
  }

  /**
   * A session ended: stop every upload and forget every slot, without telling the API (the token is gone; unfinished uploads expire on their
   * own). An aborted upload never runs its `onReady`, so nothing is attached under the next member's token.
   */
  reset(): void {
    this.dispose();
    this.fingerprints.clear();
    this.store.resetAll();
  }

  /** Stops everything, including the polling (the screen that owned this engine is gone). */
  dispose(): void {
    for (const ctl of this.jobs.values()) ctl.abort();
    this.jobs.clear();
  }

  private async run(slot: string, file: File, request: UploadRequest, ctl: AbortController, onReady?: OnReady): Promise<void> {
    const { signal } = ctl;
    const set = (patch: Partial<UploadSnapshot>) => {
      if (!signal.aborted) this.store.set(slot, patch);
    };
    const fingerprint = uploadFingerprint(file, request.purpose, request.orgId);
    this.fingerprints.set(slot, fingerprint);
    try {
      const problem = this.check(file, request);
      if (problem) return set({ state: "failed", progress: 0, assetId: null, error: problem, urls: null });
      set({ state: "uploading", progress: 0, assetId: null, error: null, urls: null });

      const opened = await this.open(file, request, fingerprint, signal);
      if (opened.kind === "known") {
        // This file was already uploaded in an earlier visit: just follow its processing.
        set({ state: "processing", progress: 1, assetId: opened.assetId });
        return await this.follow(opened.assetId, opened.asset, fingerprint, signal, set, slot, onReady);
      }
      const session = opened.session;
      set({ assetId: session.assetId });
      await this.sendParts(session, file, fingerprint, signal, set);

      let completed: AssetState;
      set({ state: "processing", progress: 1 });
      this.completing.add(slot);
      try {
        completed = await this.complete(session);
      } catch (e) {
        // The API no longer agrees with what was stored (bad ETags, missing object): do not resume from it again.
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429) savedUploads.clear(fingerprint);
        throw e;
      } finally {
        this.completing.delete(slot);
      }
      await this.follow(session.assetId, completed, fingerprint, signal, set, slot, onReady);
    } catch (e) {
      if (signal.aborted) return;
      set({ state: "failed", error: e instanceof UploadError ? e.message : friendlyMessage(e) });
    }
  }

  private check(file: File, request: UploadRequest): string | null {
    if (!acceptsFile(file, request.accept)) return "This file type is not supported here.";
    if (!file.type) return "We could not tell what kind of file this is.";
    if (request.maxBytes !== undefined && file.size > request.maxBytes) return `This file is larger than the ${sizeText(request.maxBytes)} limit.`;
    if (file.size < 1) return "This file is empty.";
    return null;
  }

  /** Picks up the stored upload of this file when the API still has it waiting; otherwise creates a new one. */
  private async open(file: File, request: UploadRequest, fingerprint: string, signal: AbortSignal): Promise<Opened> {
    const saved = savedUploads.load(fingerprint);
    if (saved) {
      const resumed = await this.resume(saved, fingerprint, signal);
      if (resumed) return resumed;
    }
    const body: CreateBody = { purpose: request.purpose, filename: file.name, mime: file.type, size: file.size, ...(request.orgId ? { orgId: request.orgId } : {}) };
    const created = unwrap(await api.POST("/v1/media/uploads", { body }));
    if (signal.aborted) {
      // Cancelled while the session was being made: nobody will send into it.
      void this.discard(created.assetId);
      throw aborted();
    }
    const single = created.putHeaders !== undefined;
    const stored: StoredUpload = { assetId: created.assetId, partSize: created.partSize, partCount: created.partUrls.length, single, parts: {} };
    savedUploads.save(fingerprint, stored);
    return {
      kind: "session",
      session: {
        assetId: created.assetId,
        partSize: created.partSize,
        partCount: created.partUrls.length,
        single,
        headers: created.putHeaders ?? {},
        urls: new Map(created.partUrls.map((url, i) => [i + 1, url])),
        etags: new Map(),
      },
    };
  }

  private async resume(saved: StoredUpload, fingerprint: string, signal: AbortSignal): Promise<Opened | null> {
    // A single PUT URL cannot be signed again, so an interrupted image upload simply starts over.
    if (saved.single) {
      savedUploads.clear(fingerprint);
      return null;
    }
    let asset: AssetState;
    try {
      asset = unwrap(await api.GET("/v1/media/{id}", { params: { path: { id: saved.assetId } } }));
    } catch (e) {
      if (isStale(e)) {
        savedUploads.clear(fingerprint);
        return null;
      }
      throw e;
    }
    if (signal.aborted) throw aborted();
    if (asset.status !== "PENDING") {
      savedUploads.clear(fingerprint);
      // A failed file is tried again from scratch; one that is stored, processing or ready is only followed.
      return asset.status === "FAILED" ? null : { kind: "known", assetId: saved.assetId, asset };
    }
    const session: Session = {
      assetId: saved.assetId,
      partSize: saved.partSize,
      partCount: saved.partCount,
      single: false,
      headers: {},
      urls: new Map(),
      etags: new Map(Object.entries(saved.parts).map(([n, etag]) => [Number(n), etag])),
    };
    const missing = pendingParts(session);
    if (missing.length > 0) {
      try {
        await this.resign(session, missing);
      } catch (e) {
        if (isStale(e)) {
          savedUploads.clear(fingerprint);
          return null;
        }
        throw e;
      }
    }
    return { kind: "session", session };
  }

  /** Fresh signed URLs for `numbers` (valid 1 h). Throws the API's error, e.g. when the hourly allowance of 60 is used up. */
  private async resign(session: Session, numbers: number[]): Promise<void> {
    for (let i = 0; i < numbers.length; i += MAX_RESIGN) {
      const partNumbers = numbers.slice(i, i + MAX_RESIGN);
      const res = unwrap(await api.POST("/v1/media/uploads/{id}/parts", { params: { path: { id: session.assetId } }, body: { partNumbers } }));
      for (const p of res.parts) session.urls.set(p.partNumber, p.url);
    }
  }

  /** One re-sign serves every part that hit an expired URL at the same time. */
  private async refreshUrl(session: Session, part: number, failedUrl: string): Promise<void> {
    if (session.urls.get(part) !== failedUrl) return;
    session.resigning ??= this.resign(session, pendingParts(session)).finally(() => {
      session.resigning = undefined;
    });
    await session.resigning;
  }

  private async sendParts(session: Session, file: File, fingerprint: string, signal: AbortSignal, set: (patch: Partial<UploadSnapshot>) => void): Promise<void> {
    const inner = new AbortController();
    const stop = () => inner.abort();
    signal.addEventListener("abort", stop, { once: true });
    const inFlight = new Map<number, number>();
    const sizeOf = (n: number) => Math.min(session.partSize, file.size - (n - 1) * session.partSize);
    let doneBytes = [...session.etags.keys()].reduce((sum, n) => sum + sizeOf(n), 0);
    const report = () => {
      let sent = doneBytes;
      for (const v of inFlight.values()) sent += v;
      set({ progress: Math.min(1, sent / file.size) });
    };
    report();

    const queue = pendingParts(session);
    let failure: unknown = null;

    const sendPart = async (n: number): Promise<void> => {
      const body = file.slice((n - 1) * session.partSize, Math.min(n * session.partSize, file.size));
      let attempt = 0;
      let resigned = false;
      for (;;) {
        const url = session.urls.get(n);
        if (!url) throw new UploadError("The upload could not continue. Choose the file again.");
        const res = await putPart({
          url,
          body,
          headers: session.headers,
          signal: inner.signal,
          onProgress: (loaded) => {
            inFlight.set(n, loaded);
            report();
          },
        });
        inFlight.delete(n);
        if (res.status >= 200 && res.status < 300 && (session.single || res.etag)) {
          session.etags.set(n, res.etag ?? "");
          doneBytes += sizeOf(n);
          if (!session.single) {
            const stored = savedUploads.load(fingerprint);
            if (stored) savedUploads.save(fingerprint, { ...stored, parts: { ...stored.parts, [n]: res.etag as string } });
          }
          report();
          return;
        }
        report();
        if (res.status === 403 && !session.single && !resigned) {
          // The URL expired (they last an hour): ask for new ones once, without using up a retry.
          resigned = true;
          await this.refreshUrl(session, n, url);
          continue;
        }
        attempt += 1;
        if (attempt > this.retries) {
          throw new UploadError("The upload failed after several tries. Check your connection, then choose the file again to continue where it stopped.");
        }
        await sleep(this.backoffMs(attempt), inner.signal);
      }
    };

    const worker = async () => {
      while (!inner.signal.aborted) {
        const n = queue.shift();
        if (n === undefined) return;
        try {
          await sendPart(n);
        } catch (e) {
          if (failure === null && !signal.aborted) failure = e;
          inner.abort();
          return;
        }
      }
    };

    try {
      await Promise.all(Array.from({ length: Math.min(this.concurrency, Math.max(queue.length, 1)) }, worker));
    } finally {
      signal.removeEventListener("abort", stop);
    }
    if (signal.aborted) throw aborted();
    if (failure !== null) throw failure;
  }

  private async complete(session: Session): Promise<AssetState> {
    const params = { path: { id: session.assetId } };
    if (session.single) return unwrap(await api.POST("/v1/media/uploads/{id}/complete", { params }));
    const parts = [...session.etags.entries()].sort((a, b) => a[0] - b[0]).map(([partNumber, etag]) => ({ partNumber, etag }));
    return unwrap(await api.POST("/v1/media/uploads/{id}/complete", { params, body: { parts } }));
  }

  /**
   * Hands a READY asset to its owner exactly once, then empties the slot: the slot is the only record that this upload exists, so once it has
   * been handled a screen that mounts later finds nothing to attach (a removed picture stays removed). The handler deals with its own failures.
   */
  private async deliver(slot: string, signal: AbortSignal, assetId: string, urls: Record<string, string> | null, onReady?: OnReady): Promise<void> {
    if (!onReady || signal.aborted) return;
    try {
      await onReady(assetId, urls);
    } catch {
      // Whoever attaches reports its own errors; the upload itself is done.
    }
    if (!signal.aborted) this.store.reset(slot);
  }

  /** Follows the asset until the API says READY or FAILED, asking every `pollMs`. */
  private async follow(
    assetId: string,
    first: AssetState,
    fingerprint: string,
    signal: AbortSignal,
    set: (patch: Partial<UploadSnapshot>) => void,
    slot: string,
    onReady?: OnReady,
  ): Promise<void> {
    let current = first;
    for (;;) {
      if (current.status === "READY") {
        savedUploads.clear(fingerprint);
        const urls = current.urls ?? null;
        set({ state: "ready", progress: 1, assetId, error: null, urls });
        return await this.deliver(slot, signal, assetId, urls, onReady);
      }
      if (current.status === "FAILED") {
        savedUploads.clear(fingerprint);
        return set({ state: "failed", error: "We could not process this file. Check it opens on your device, then upload it again." });
      }
      await sleep(this.pollMs, signal);
      try {
        current = unwrap(await api.GET("/v1/media/{id}", { params: { path: { id: assetId } } }));
      } catch (e) {
        if (signal.aborted) throw aborted();
        // A dropped request or a 5xx is not the end of the upload: ask again at the next tick.
        if (isStale(e)) throw e;
      }
    }
  }
}

function pendingParts(session: Session): number[] {
  const out: number[] = [];
  for (let n = 1; n <= session.partCount; n++) if (!session.etags.has(n)) out.push(n);
  return out;
}

/** The API answered that this upload is not there to continue (gone, finished, not yours). */
function isStale(e: unknown): boolean {
  return e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 429;
}
