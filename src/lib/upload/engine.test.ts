import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const get = vi.fn();
const post = vi.fn();
const del = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a), DELETE: (...a: unknown[]) => del(...a) } };
});

import { UploadEngine } from "./engine";
import { savedUploads, uploadFingerprint } from "./store";

/** A stand-in for XMLHttpRequest: every PUT waits until the test answers it (or `auto` does). */
class FakeXHR {
  static all: FakeXHR[] = [];
  static auto: ((x: FakeXHR) => void) | null = null;
  upload: { onprogress: ((e: { loaded: number; lengthComputable: boolean }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  ontimeout: (() => void) | null = null;
  status = 0;
  method = "";
  url = "";
  body: Blob | null = null;
  reqHeaders: Record<string, string> = {};
  respHeaders: Record<string, string> = {};
  aborted = false;
  settled = false;
  open(method: string, url: string) {
    this.method = method;
    this.url = url;
  }
  setRequestHeader(k: string, v: string) {
    this.reqHeaders[k] = v;
  }
  send(body: Blob) {
    this.body = body;
    FakeXHR.all.push(this);
    if (FakeXHR.auto) queueMicrotask(() => !this.aborted && FakeXHR.auto?.(this));
  }
  abort() {
    this.aborted = true;
    this.onabort?.();
  }
  getResponseHeader(name: string) {
    return this.respHeaders[name.toLowerCase()] ?? null;
  }
  respond(status: number, etag?: string) {
    this.settled = true;
    this.status = status;
    this.respHeaders = etag ? { etag } : {};
    this.onload?.();
  }
  fail() {
    this.settled = true;
    this.onerror?.();
  }
  get partNumber() {
    return Number(new URL(this.url).searchParams.get("partNumber"));
  }
  get inFlight() {
    return !this.settled && !this.aborted;
  }
}

const ok = (data: unknown, status = 200) => ({ data, response: { status } });
const refusal = (status: number, code: string) => ({ error: { error: { code, message: "m", details: null }, requestId: "r1" }, response: { status } });
const flush = () => new Promise<void>((r) => setTimeout(r, 0));
const until = async (cond: () => boolean) => {
  for (let i = 0; i < 200 && !cond(); i++) await flush();
  expect(cond()).toBe(true);
};

const PART = 10;
const partUrls = (n: number, tag = "a") => Array.from({ length: n }, (_, i) => `https://r2.test/obj?partNumber=${i + 1}&sig=${tag}`);
const fileOf = (bytes: number, name = "lesson.mp4") => new File([new Uint8Array(bytes)], name, { type: "video/mp4", lastModified: 1000 });
const asset = (status: string, extra: Record<string, unknown> = {}) => ok({ id: "asset-1", status, urls: null, failureReason: null, ...extra });
const request = { purpose: "course_lesson" as const };
const newEngine = () => new UploadEngine({ backoffMs: () => 0, pollMs: 3000 });

function serve(parts: number, extra: Record<string, unknown> = {}) {
  post.mockImplementation(async (path: string) => {
    if (path === "/v1/media/uploads") return ok({ assetId: "asset-1", partSize: PART, partUrls: partUrls(parts), ...extra }, 201);
    if (path === "/v1/media/uploads/{id}/complete") return asset("PROCESSING");
    throw new Error(`unexpected ${path}`);
  });
}
const calls = (path: string) => post.mock.calls.filter((c) => c[0] === path);

beforeEach(() => {
  FakeXHR.all = [];
  FakeXHR.auto = null;
  vi.stubGlobal("XMLHttpRequest", FakeXHR);
  get.mockReset();
  post.mockReset();
  sessionStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("UploadEngine", () => {
  it("sends at most 3 parts at a time and starts the next as one finishes", async () => {
    serve(7);
    const engine = newEngine();
    void engine.start("s", fileOf(65), request);
    await until(() => FakeXHR.all.length === 3);
    await flush();
    expect(FakeXHR.all).toHaveLength(3);
    expect(FakeXHR.all.map((x) => x.partNumber)).toEqual([1, 2, 3]);
    FakeXHR.all[1].respond(200, '"e2"');
    await until(() => FakeXHR.all.length === 4);
    expect(FakeXHR.all[3].partNumber).toBe(4);
    expect(FakeXHR.all.filter((x) => x.inFlight)).toHaveLength(3);
    // Each part carries exactly its slice: the last one is the 5-byte remainder.
    expect(FakeXHR.all[0].body?.size).toBe(10);
    engine.dispose();
  });

  it("reads each part's ETag from the response header and completes with all of them in order", async () => {
    serve(3);
    FakeXHR.auto = (x) => x.respond(200, `"etag-${x.partNumber}"`);
    const engine = newEngine();
    get.mockResolvedValue(asset("PROCESSING"));
    void engine.start("s", fileOf(25), request);
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    expect(calls("/v1/media/uploads/{id}/complete")[0][1]).toMatchObject({
      params: { path: { id: "asset-1" } },
      body: { parts: [{ partNumber: 1, etag: '"etag-1"' }, { partNumber: 2, etag: '"etag-2"' }, { partNumber: 3, etag: '"etag-3"' }] },
    });
    expect(engine.store.get("s").state).toBe("processing");
    engine.dispose();
  });

  it("creates the upload with the file's purpose, name, type and size", async () => {
    serve(1);
    FakeXHR.auto = (x) => x.respond(200, '"e"');
    get.mockResolvedValue(asset("PROCESSING"));
    const engine = newEngine();
    void engine.start("s", fileOf(5), { purpose: "course_lesson", orgId: "org-1" });
    await until(() => calls("/v1/media/uploads").length === 1);
    expect(calls("/v1/media/uploads")[0][1]).toEqual({ body: { purpose: "course_lesson", filename: "lesson.mp4", mime: "video/mp4", size: 5, orgId: "org-1" } });
    engine.dispose();
  });

  it("retries a failing part 3 times, then fails the whole upload without completing it", async () => {
    serve(2);
    FakeXHR.auto = (x) => (x.partNumber === 2 ? x.respond(500) : x.respond(200, '"e1"'));
    const engine = newEngine();
    await engine.start("s", fileOf(15), request);
    expect(FakeXHR.all.filter((x) => x.partNumber === 2)).toHaveLength(4);
    expect(FakeXHR.all.filter((x) => x.partNumber === 1)).toHaveLength(1);
    expect(engine.store.get("s").state).toBe("failed");
    expect(engine.store.get("s").error).toMatch(/upload/i);
    expect(calls("/v1/media/uploads/{id}/complete")).toHaveLength(0);
  });

  it("cancel asks the API to drop the unfinished upload and forgets it, so the same file starts a new one", async () => {
    serve(7);
    del.mockResolvedValue({ data: undefined, response: { ok: true, status: 204 } });
    const engine = newEngine();
    const file = fileOf(65);
    const done = engine.start("s", file, request);
    await until(() => FakeXHR.all.length === 3);
    const assetId = engine.store.get("s").assetId;
    expect(assetId).toBeTruthy();
    engine.cancel("s");
    await done;
    await flush();
    expect(del).toHaveBeenCalledWith("/v1/media/uploads/{id}", { params: { path: { id: assetId } } });
    expect(savedUploads.load(uploadFingerprint(file, request.purpose))).toBeNull();
  });

  it("recovers when a part fails twice (network drop) and then succeeds", async () => {
    serve(1);
    let n = 0;
    FakeXHR.auto = (x) => (++n <= 2 ? x.fail() : x.respond(200, '"e1"'));
    get.mockResolvedValue(asset("PROCESSING"));
    const engine = newEngine();
    void engine.start("s", fileOf(5), request);
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    expect(FakeXHR.all).toHaveLength(3);
    engine.dispose();
  });

  it("fails the part when the storage does not expose an ETag", async () => {
    serve(1);
    FakeXHR.auto = (x) => x.respond(200);
    const engine = newEngine();
    await engine.start("s", fileOf(5), request);
    expect(engine.store.get("s").state).toBe("failed");
    expect(calls("/v1/media/uploads/{id}/complete")).toHaveLength(0);
  });

  it("re-signs once through /parts on a 403 and continues with the new URL without losing finished parts", async () => {
    serve(3);
    post.mockImplementation(async (path: string, init: { body?: { partNumbers?: number[] } }) => {
      if (path === "/v1/media/uploads") return ok({ assetId: "asset-1", partSize: PART, partUrls: partUrls(3) }, 201);
      if (path === "/v1/media/uploads/{id}/parts") return ok({ parts: (init.body?.partNumbers ?? []).map((partNumber) => ({ partNumber, url: `https://r2.test/obj?partNumber=${partNumber}&sig=fresh` })) });
      return asset("PROCESSING");
    });
    FakeXHR.auto = (x) => (x.url.includes("sig=a") && x.partNumber >= 2 ? x.respond(403) : x.respond(200, `"e${x.partNumber}"`));
    get.mockResolvedValue(asset("PROCESSING"));
    const engine = newEngine();
    void engine.start("s", fileOf(25), request);
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    const resigns = calls("/v1/media/uploads/{id}/parts");
    expect(resigns).toHaveLength(1);
    expect(resigns[0][1]).toMatchObject({ params: { path: { id: "asset-1" } }, body: { partNumbers: [2, 3] } });
    expect(FakeXHR.all.filter((x) => x.partNumber === 1)).toHaveLength(1);
    expect(FakeXHR.all.filter((x) => x.partNumber === 2 && x.url.includes("sig=fresh"))).toHaveLength(1);
    engine.dispose();
  });

  it("does not loop on a 403 from a freshly signed URL: it counts as a failed attempt and ends", async () => {
    post.mockImplementation(async (path: string, init: { body?: { partNumbers?: number[] } }) => {
      if (path === "/v1/media/uploads") return ok({ assetId: "asset-1", partSize: PART, partUrls: partUrls(1) }, 201);
      if (path === "/v1/media/uploads/{id}/parts") return ok({ parts: (init.body?.partNumbers ?? []).map((partNumber) => ({ partNumber, url: `https://r2.test/obj?partNumber=${partNumber}&sig=fresh` })) });
      return asset("PROCESSING");
    });
    FakeXHR.auto = (x) => x.respond(403);
    const engine = newEngine();
    await engine.start("s", fileOf(5), request);
    expect(calls("/v1/media/uploads/{id}/parts")).toHaveLength(1);
    expect(engine.store.get("s").state).toBe("failed");
  });

  it("fails with the API's message when re-signing is refused", async () => {
    post.mockImplementation(async (path: string) => {
      if (path === "/v1/media/uploads") return ok({ assetId: "asset-1", partSize: PART, partUrls: partUrls(1) }, 201);
      return refusal(429, "RATE_LIMITED");
    });
    FakeXHR.auto = (x) => x.respond(403);
    const engine = newEngine();
    await engine.start("s", fileOf(5), request);
    expect(engine.store.get("s")).toMatchObject({ state: "failed", error: expect.stringMatching(/too many attempts/i) });
  });

  it("keeps the asset id and finished part numbers in sessionStorage, never URLs", async () => {
    serve(2);
    FakeXHR.auto = (x) => (x.partNumber === 1 ? x.respond(200, '"e1"') : undefined);
    const engine = newEngine();
    const file = fileOf(15);
    void engine.start("s", file, request);
    await until(() => FakeXHR.all.length === 2 && FakeXHR.all[0].settled);
    await flush();
    const stored = JSON.stringify(Object.fromEntries(Object.entries(sessionStorage)));
    expect(stored).toContain("asset-1");
    expect(stored).not.toContain("r2.test");
    expect(savedUploads.load(uploadFingerprint(file, "course_lesson"))).toMatchObject({ assetId: "asset-1", parts: { 1: '"e1"' } });
    engine.dispose();
  });

  it("resumes after a reload: same asset, only the missing parts are sent, and no second asset is created", async () => {
    const file = fileOf(35);
    const fp = uploadFingerprint(file, "course_lesson");
    savedUploads.save(fp, { assetId: "asset-1", partSize: PART, partCount: 4, single: false, parts: { 1: '"e1"', 2: '"e2"' } });
    get.mockResolvedValueOnce(asset("PENDING")).mockResolvedValue(asset("PROCESSING"));
    post.mockImplementation(async (path: string, init: { body?: { partNumbers?: number[] } }) => {
      if (path === "/v1/media/uploads/{id}/parts") return ok({ parts: (init.body?.partNumbers ?? []).map((partNumber) => ({ partNumber, url: `https://r2.test/obj?partNumber=${partNumber}&sig=new` })) });
      if (path === "/v1/media/uploads/{id}/complete") return asset("PROCESSING");
      throw new Error(`unexpected ${path}`);
    });
    FakeXHR.auto = (x) => x.respond(200, `"e${x.partNumber}"`);
    const engine = newEngine();
    void engine.start("s", file, request);
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    expect(calls("/v1/media/uploads")).toHaveLength(0);
    expect(calls("/v1/media/uploads/{id}/parts")[0][1]).toMatchObject({ body: { partNumbers: [3, 4] } });
    expect(FakeXHR.all.map((x) => x.partNumber).sort()).toEqual([3, 4]);
    expect(calls("/v1/media/uploads/{id}/complete")[0][1]).toMatchObject({
      body: { parts: [1, 2, 3, 4].map((partNumber) => ({ partNumber, etag: `"e${partNumber}"` })) },
    });
    engine.dispose();
  });

  it("an interrupted upload picks up where it stopped when the same file is chosen again", async () => {
    serve(3);
    const file = fileOf(25);
    FakeXHR.auto = (x) => (x.partNumber === 1 ? x.respond(200, '"e1"') : undefined);
    const first = newEngine();
    void first.start("s", file, request);
    await until(() => FakeXHR.all.length === 3 && FakeXHR.all[0].settled);
    first.dispose(); // the tab goes away with parts 2 and 3 in flight

    FakeXHR.all = [];
    get.mockResolvedValueOnce(asset("PENDING")).mockResolvedValue(asset("PROCESSING"));
    post.mockImplementation(async (path: string, init: { body?: { partNumbers?: number[] } }) => {
      if (path === "/v1/media/uploads/{id}/parts") return ok({ parts: (init.body?.partNumbers ?? []).map((partNumber) => ({ partNumber, url: `https://r2.test/obj?partNumber=${partNumber}&sig=new` })) });
      return asset("PROCESSING");
    });
    FakeXHR.auto = (x) => x.respond(200, `"e${x.partNumber}"`);
    const second = newEngine();
    void second.start("s", file, request);
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    expect(FakeXHR.all.map((x) => x.partNumber).sort()).toEqual([2, 3]);
    expect(calls("/v1/media/uploads")).toHaveLength(1); // only the very first run created an asset
    second.dispose();
  });

  it("completes straight away when every part is already stored", async () => {
    const file = fileOf(15);
    savedUploads.save(uploadFingerprint(file, "course_lesson"), { assetId: "asset-1", partSize: PART, partCount: 2, single: false, parts: { 1: '"e1"', 2: '"e2"' } });
    get.mockResolvedValue(asset("PENDING"));
    post.mockResolvedValue(asset("PROCESSING"));
    const engine = newEngine();
    void engine.start("s", file, request);
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    expect(FakeXHR.all).toHaveLength(0);
    expect(calls("/v1/media/uploads/{id}/parts")).toHaveLength(0);
    engine.dispose();
  });

  it("starts a fresh upload when the stored one is gone on the server", async () => {
    const file = fileOf(5);
    savedUploads.save(uploadFingerprint(file, "course_lesson"), { assetId: "old", partSize: PART, partCount: 1, single: false, parts: {} });
    get.mockImplementation(async (_p: string, init: { params: { path: { id: string } } }) => (init.params.path.id === "old" ? refusal(404, "MEDIA_NOT_FOUND") : asset("PROCESSING")));
    serve(1);
    FakeXHR.auto = (x) => x.respond(200, '"e1"');
    const engine = newEngine();
    void engine.start("s", file, request);
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    expect(calls("/v1/media/uploads")).toHaveLength(1);
    engine.dispose();
  });

  it("a stored upload that is already processing just resumes polling", async () => {
    const file = fileOf(15);
    savedUploads.save(uploadFingerprint(file, "course_lesson"), { assetId: "asset-1", partSize: PART, partCount: 2, single: false, parts: { 1: '"e1"' } });
    get.mockResolvedValue(asset("PROCESSING"));
    const engine = newEngine();
    void engine.start("s", file, request);
    await until(() => engine.store.get("s").state === "processing");
    expect(post).not.toHaveBeenCalled();
    expect(FakeXHR.all).toHaveLength(0);
    engine.dispose();
  });

  it("cancel aborts every part in flight and starts no more", async () => {
    serve(7);
    const engine = newEngine();
    const done = engine.start("s", fileOf(65), request);
    await until(() => FakeXHR.all.length === 3);
    engine.cancel("s");
    await done;
    expect(FakeXHR.all.every((x) => x.aborted)).toBe(true);
    await flush();
    expect(FakeXHR.all).toHaveLength(3);
    expect(engine.store.get("s")).toMatchObject({ state: "idle", progress: 0 });
    expect(calls("/v1/media/uploads/{id}/complete")).toHaveLength(0);
  });

  it("reports progress as the share of bytes sent", async () => {
    serve(2);
    const engine = newEngine();
    void engine.start("s", fileOf(20), request);
    await until(() => FakeXHR.all.length === 2);
    FakeXHR.all[0].upload.onprogress?.({ loaded: 10, lengthComputable: true });
    FakeXHR.all[1].upload.onprogress?.({ loaded: 5, lengthComputable: true });
    expect(engine.store.get("s").progress).toBeCloseTo(0.75, 2);
    expect(engine.store.get("s").state).toBe("uploading");
    engine.dispose();
  });

  it("sends an image in one PUT with the headers the API names and completes without a part list", async () => {
    post.mockImplementation(async (path: string) => {
      if (path === "/v1/media/uploads") return ok({ assetId: "asset-1", partSize: PART, partUrls: ["https://r2.test/obj?sig=a"], putHeaders: { "Content-Type": "image/png" } }, 201);
      return asset("PROCESSING");
    });
    FakeXHR.auto = (x) => x.respond(200);
    get.mockResolvedValue(asset("PROCESSING"));
    const engine = newEngine();
    void engine.start("s", new File([new Uint8Array(8)], "a.png", { type: "image/png" }), { purpose: "thumbnail" });
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    expect(FakeXHR.all).toHaveLength(1);
    expect(FakeXHR.all[0].reqHeaders["Content-Type"]).toBe("image/png");
    expect(calls("/v1/media/uploads/{id}/complete")[0][1]).toEqual({ params: { path: { id: "asset-1" } } });
    engine.dispose();
  });

  it("refuses a file of the wrong type or size before asking the API for anything", async () => {
    const engine = newEngine();
    await engine.start("a", fileOf(5, "x.mp4"), { purpose: "course_lesson", accept: "image/*" });
    expect(engine.store.get("a")).toMatchObject({ state: "failed", error: expect.stringMatching(/type/i) });
    await engine.start("b", fileOf(50), { purpose: "course_lesson", accept: "video/*", maxBytes: 20 });
    expect(engine.store.get("b")).toMatchObject({ state: "failed", error: expect.stringMatching(/larger/i) });
    expect(post).not.toHaveBeenCalled();
  });

  it("shows the API's reason when the upload cannot start", async () => {
    post.mockResolvedValue(refusal(403, "FORBIDDEN"));
    const engine = newEngine();
    await engine.start("s", fileOf(5), request);
    expect(engine.store.get("s")).toMatchObject({ state: "failed", error: expect.stringMatching(/permission/i) });
  });

  describe("processing", () => {
    beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));

    async function reachProcessing(engine: UploadEngine) {
      serve(1);
      FakeXHR.auto = (x) => x.respond(200, '"e1"');
      void engine.start("s", fileOf(5), request);
      for (let i = 0; i < 50 && engine.store.get("s").state !== "processing"; i++) await vi.advanceTimersByTimeAsync(0);
      expect(engine.store.get("s").state).toBe("processing");
    }

    it("polls GET /v1/media/:id every 3 seconds until READY, then hands over the public URLs", async () => {
      get.mockResolvedValueOnce(asset("PROCESSING")).mockResolvedValueOnce(asset("PROCESSING")).mockResolvedValue(asset("READY", { urls: { "256": "https://cdn.test/a.webp" } }));
      const engine = newEngine();
      await reachProcessing(engine);
      expect(get).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(2999);
      expect(get).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      expect(get).toHaveBeenCalledTimes(1);
      expect(get).toHaveBeenCalledWith("/v1/media/{id}", { params: { path: { id: "asset-1" } } });
      await vi.advanceTimersByTimeAsync(3000);
      expect(get).toHaveBeenCalledTimes(2);
      expect(engine.store.get("s").state).toBe("processing");
      await vi.advanceTimersByTimeAsync(3000);
      expect(engine.store.get("s")).toMatchObject({ state: "ready", assetId: "asset-1", progress: 1, urls: { "256": "https://cdn.test/a.webp" } });
      await vi.advanceTimersByTimeAsync(9000);
      expect(get).toHaveBeenCalledTimes(3);
      expect(sessionStorage.length).toBe(0);
    });

    it("stops polling and reports why when processing FAILED", async () => {
      get.mockResolvedValue(asset("FAILED", { failureReason: "UNSUPPORTED_VIDEO" }));
      const engine = newEngine();
      await reachProcessing(engine);
      await vi.advanceTimersByTimeAsync(3000);
      expect(engine.store.get("s")).toMatchObject({ state: "failed", assetId: "asset-1" });
      expect(engine.store.get("s").error).toMatch(/could not process/i);
      await vi.advanceTimersByTimeAsync(9000);
      expect(get).toHaveBeenCalledTimes(1);
    });

    it("keeps polling through a dropped request", async () => {
      get.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(asset("READY"));
      const engine = newEngine();
      await reachProcessing(engine);
      await vi.advanceTimersByTimeAsync(3000);
      expect(engine.store.get("s").state).toBe("processing");
      await vi.advanceTimersByTimeAsync(3000);
      expect(engine.store.get("s").state).toBe("ready");
    });

    it("stops polling when the engine is disposed (the provider unmounts)", async () => {
      get.mockResolvedValue(asset("PROCESSING"));
      const engine = newEngine();
      await reachProcessing(engine);
      await vi.advanceTimersByTimeAsync(3000);
      expect(get).toHaveBeenCalledTimes(1);
      engine.dispose();
      await vi.advanceTimersByTimeAsync(30000);
      expect(get).toHaveBeenCalledTimes(1);
    });
  });
});

describe("attaching a finished upload", () => {
  const quick = () => new UploadEngine({ backoffMs: () => 0, pollMs: 5 });

  it("runs onReady from the engine when the asset is READY, with nothing mounted, and frees the slot afterwards", async () => {
    serve(1);
    FakeXHR.auto = (x) => x.respond(200, '"e1"');
    get.mockResolvedValue(asset("READY", { urls: { "256": "https://cdn.test/a.webp" } }));
    const onReady = vi.fn(async () => {});
    const engine = quick();
    await engine.start("s", fileOf(5), request, onReady);
    expect(onReady).toHaveBeenCalledTimes(1);
    expect(onReady).toHaveBeenCalledWith("asset-1", { "256": "https://cdn.test/a.webp" });
    // handled: the slot is empty again, so a screen that mounts later has nothing to attach a second time
    expect(engine.store.get("s").state).toBe("idle");
    expect(engine.store.get("s").assetId).toBeNull();
  });

  it("is not called while the asset is still processing", async () => {
    serve(1);
    FakeXHR.auto = (x) => x.respond(200, '"e1"');
    get.mockResolvedValueOnce(asset("PROCESSING")).mockResolvedValue(asset("READY"));
    const onReady = vi.fn();
    await quick().start("s", fileOf(5), request, onReady);
    expect(get).toHaveBeenCalledTimes(2);
    expect(onReady).toHaveBeenCalledTimes(1);
  });

  it("frees the slot even when attaching throws, and never calls onReady for a failed or cancelled upload", async () => {
    serve(1);
    FakeXHR.auto = (x) => x.respond(200, '"e1"');
    get.mockResolvedValue(asset("READY"));
    const engine = quick();
    await engine.start("s", fileOf(5), request, () => Promise.reject(new Error("attach failed")));
    expect(engine.store.get("s").state).toBe("idle");

    get.mockReset();
    get.mockResolvedValue(asset("FAILED"));
    const onReady = vi.fn();
    await engine.start("s2", fileOf(5, "b.mp4"), request, onReady);
    expect(engine.store.get("s2").state).toBe("failed");
    expect(onReady).not.toHaveBeenCalled();
  });

  it("a cancel that lands while the upload is being completed is ignored: the asset is not deleted and still gets attached", async () => {
    serve(1);
    del.mockResolvedValue({ data: undefined, response: { ok: true, status: 204 } });
    let finishComplete: (v: unknown) => void = () => {};
    post.mockImplementation(async (path: string) => {
      if (path === "/v1/media/uploads") return ok({ assetId: "asset-1", partSize: PART, partUrls: partUrls(1) }, 201);
      if (path === "/v1/media/uploads/{id}/complete") return new Promise((r) => (finishComplete = r));
      throw new Error(`unexpected ${path}`);
    });
    FakeXHR.auto = (x) => x.respond(200, '"e1"');
    get.mockResolvedValue(asset("READY"));
    const onReady = vi.fn();
    const engine = quick();
    const done = engine.start("s", fileOf(5), request, onReady);
    await until(() => calls("/v1/media/uploads/{id}/complete").length === 1);
    engine.cancel("s");
    await flush();
    expect(del).not.toHaveBeenCalled();
    finishComplete(asset("PROCESSING"));
    await done;
    expect(onReady).toHaveBeenCalledWith("asset-1", null);
  });
});
