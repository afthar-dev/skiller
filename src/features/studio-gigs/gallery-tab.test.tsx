import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
type UploadOptions = { slot: string; purpose: string; onReady?: (assetId: string, urls: null) => unknown };
const uploads = vi.hoisted(() => ({ bySlot: {} as Record<string, unknown>, idle: null as unknown, options: {} as Record<string, UploadOptions> }));
vi.mock("@/lib/upload", () => ({
  useUpload: (o: UploadOptions) => {
    uploads.options[o.slot] = o;
    return uploads.bySlot[o.slot] ?? uploads.idle;
  },
}));

import { GalleryTab } from "./gallery-tab";
import { studioGig } from "@/test/gig-support";
import { fail, ok, renderWithClient, upload, wire } from "@/test/studio-support";

let data = studioGig();

beforeEach(() => {
  data = studioGig({ coverAssetId: "cov", galleryAssetIds: ["a1", "a2", "a3"] });
  uploads.idle = upload("idle");
  uploads.bySlot = {};
  uploads.options = {};
  wire(api, {
    "GET /v1/media/{id}": (o) => ok({ id: o.params?.path?.id, status: "READY", urls: { "256": `https://media.test/${o.params?.path?.id}-256.webp`, "1024": `https://media.test/${o.params?.path?.id}-1024.webp` } }),
    "PATCH /v1/studio/gigs/{id}": (o) => ok({ ...data, ...(o.body as object) }),
  });
});
const patched = () => (api.PATCH.mock.calls.at(-1)![1] as { body: Record<string, unknown> }).body;

describe("gig gallery", () => {
  it("uses UploadField for the cover (thumbnail) and the gallery (gig_gallery), each with its own slot", () => {
    renderWithClient(<GalleryTab gig={data} locked={false} />);
    expect(uploads.options["gig-g1-cover"].purpose).toBe("thumbnail");
    expect(uploads.options["gig-g1-gallery"].purpose).toBe("gig_gallery");
    expect(screen.getByLabelText("Replace cover")).toBeInTheDocument();
    expect(screen.getByLabelText("Add a gallery picture")).toBeInTheDocument();
  });

  it("attaches the cover only when the upload engine reports it READY", async () => {
    uploads.bySlot["gig-g1-cover"] = upload("processing");
    renderWithClient(<GalleryTab gig={data} locked={false} />);
    // Uploading, processing or failed: nothing is sent.
    expect(api.PATCH).not.toHaveBeenCalled();
    await act(async () => void (await uploads.options["gig-g1-cover"].onReady!("new-cover", null)));
    expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/gigs/{id}", { params: { path: { id: "g1" } }, body: { coverAssetId: "new-cover" } });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("appends a ready picture to the gallery in order, and not twice", async () => {
    renderWithClient(<GalleryTab gig={data} locked={false} />);
    await act(async () => void (await uploads.options["gig-g1-gallery"].onReady!("a4", null)));
    expect(patched()).toEqual({ galleryAssetIds: ["a1", "a2", "a3", "a4"] });
    api.PATCH.mockClear();
    await act(async () => void (await uploads.options["gig-g1-gallery"].onReady!("a2", null)));
    expect(api.PATCH).not.toHaveBeenCalled();
  });

  it("shows no upload progress as attached: a processing gallery upload leaves the gig as it is", () => {
    uploads.bySlot["gig-g1-gallery"] = upload("uploading");
    renderWithClient(<GalleryTab gig={data} locked={false} />);
    expect(api.PATCH).not.toHaveBeenCalled();
    expect(screen.getAllByRole("img", { name: /Gallery picture/ })).toHaveLength(3);
  });

  it("removes and reorders pictures, saving the whole list each time", async () => {
    renderWithClient(<GalleryTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Move picture 3 earlier" }));
    await waitFor(() => expect(patched()).toEqual({ galleryAssetIds: ["a1", "a3", "a2"] }));
    await userEvent.click(screen.getByRole("button", { name: "Remove picture 1" }));
    await waitFor(() => expect(patched()).toEqual({ galleryAssetIds: ["a2", "a3"] }));
    expect(screen.getByRole("button", { name: "Move picture 1 earlier" })).toBeDisabled();
  });

  it("two quick removals both stick: each is built from the latest list, not the one on screen", async () => {
    let release!: () => void;
    const held = new Promise<void>((r) => (release = r));
    api.PATCH.mockImplementationOnce(async (_p: string, o: { body: object }) => {
      await held;
      return ok({ ...data, ...o.body });
    });
    renderWithClient(<GalleryTab gig={data} locked={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Remove picture 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove picture 2" }));
    await waitFor(() => expect(patched()).toEqual({ galleryAssetIds: ["a3"] }));
    release();
  });

  it("stops offering uploads when the gallery is full", () => {
    data = studioGig({ galleryAssetIds: Array.from({ length: 10 }, (_, i) => `a${i}`) });
    renderWithClient(<GalleryTab gig={data} locked={false} />);
    expect(screen.queryByLabelText("Add a gallery picture")).not.toBeInTheDocument();
    expect(screen.getByText(/gallery is full/)).toBeInTheDocument();
  });

  it("shows why a save was refused, such as a picture that is not usable", async () => {
    wire(api, { "GET /v1/media/{id}": () => ok({ id: "x", status: "READY", urls: null }), "PATCH /v1/studio/gigs/{id}": () => fail(422, "MEDIA_NOT_USABLE", null, "This picture cannot be used here") });
    renderWithClient(<GalleryTab gig={data} locked={false} />);
    await act(async () => void (await uploads.options["gig-g1-cover"].onReady!("bad", null)));
    expect(await screen.findByRole("alert")).toHaveTextContent("This picture cannot be used here");
  });

  it("is read-only when the gig is locked", () => {
    renderWithClient(<GalleryTab gig={data} locked />);
    expect(screen.queryByLabelText("Replace cover")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Remove picture/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole("heading", { name: "Gallery" }).closest("section")!).queryByLabelText(/Add a gallery/)).not.toBeInTheDocument();
  });
});
