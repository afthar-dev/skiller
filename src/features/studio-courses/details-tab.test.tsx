import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));
type UploadOptions = { slot: string; onReady?: (assetId: string, urls: null) => unknown };
const uploads = vi.hoisted(() => ({ bySlot: {} as Record<string, unknown>, idle: null as unknown, options: {} as Record<string, UploadOptions> }));
vi.mock("@/lib/upload", () => ({
  useUpload: (o: UploadOptions) => {
    uploads.options[o.slot] = o;
    return uploads.bySlot[o.slot] ?? uploads.idle;
  },
}));

import { DetailsTab } from "./details-tab";
import { categories, course, fail, ok, renderWithClient, upload, wire } from "@/test/studio-support";

let data = course();

function routes(patch: (body: Record<string, unknown>) => unknown) {
  wire(api, {
    "GET /v1/studio/courses/{id}": () => ok(data),
    "GET /v1/categories": () => ok(categories()),
    "GET /v1/media/{id}": () => ok({ id: "a", status: "READY", urls: null }),
    "PATCH /v1/studio/courses/{id}": (o) => patch(o.body as Record<string, unknown>),
  });
}

beforeEach(() => {
  data = course();
  uploads.idle = upload("idle");
  uploads.bySlot = {};
  uploads.options = {};
});

describe("course details autosave", () => {
  it("saves a text field when it loses focus and shows Saved", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab courseId="c1" />);
    const title = await screen.findByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "Motion Basics");
    expect(api.PATCH).not.toHaveBeenCalled();
    await userEvent.tab();
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}", { params: { path: { id: "c1" } }, body: { title: "Motion Basics" } }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("sends nothing when the text did not change", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab courseId="c1" />);
    const title = await screen.findByLabelText("Title");
    await userEvent.click(title);
    await userEvent.tab();
    expect(api.PATCH).not.toHaveBeenCalled();
  });

  it("shows why a save failed, and tries again on the next blur", async () => {
    let calls = 0;
    routes((body) => (++calls === 1 ? fail(500, "INTERNAL") : ok({ ...data, ...body })));
    renderWithClient(<DetailsTab courseId="c1" />);
    const subtitle = await screen.findByLabelText("Subtitle");
    await userEvent.clear(subtitle);
    await userEvent.type(subtitle, "New");
    await userEvent.tab();
    expect(await screen.findByText(/Not saved/)).toBeInTheDocument();
    await userEvent.click(subtitle);
    await userEvent.tab();
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(api.PATCH).toHaveBeenCalledTimes(2);
  });

  it("does not send a title that is too short", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab courseId="c1" />);
    const title = await screen.findByLabelText("Title");
    await userEvent.clear(title);
    await userEvent.type(title, "ab");
    await userEvent.tab();
    expect(await screen.findByText(/at least 3 characters/)).toBeInTheDocument();
    expect(api.PATCH).not.toHaveBeenCalled();
  });

  it("lists MARKDOWN_UNSAFE issues of the description by line", async () => {
    routes(() => fail(422, "MARKDOWN_UNSAFE", { issues: [{ line: 3, kind: "html", value: "<iframe>" }, { line: 8, kind: "link", value: "data:text/html" }] }));
    renderWithClient(<DetailsTab courseId="c1" />);
    const description = await screen.findByLabelText("Description");
    await userEvent.clear(description);
    await userEvent.type(description, "bad");
    await userEvent.tab();
    expect(await screen.findByText(/Line 3: raw HTML is not allowed/)).toBeInTheDocument();
    expect(screen.getByText(/Line 8: this link is not allowed/)).toBeInTheDocument();
    expect(screen.getByText("<iframe>")).toBeInTheDocument();
  });

  it("saves a choice as soon as it changes", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab courseId="c1" />);
    await userEvent.selectOptions(await screen.findByLabelText("Level"), "ADVANCED");
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}", { params: { path: { id: "c1" } }, body: { level: "ADVANCED" } }));
  });

  it("saves tags as a list", async () => {
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab courseId="c1" />);
    const tags = await screen.findByLabelText("Tags");
    await userEvent.clear(tags);
    await userEvent.type(tags, "Motion, after effects ,motion");
    await userEvent.tab();
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}", { params: { path: { id: "c1" } }, body: { tags: ["motion", "after effects"] } }));
  });

  it("sets the thumbnail when the engine reports the upload READY, not while it is processing", async () => {
    routes((body) => ok({ ...data, ...body }));
    uploads.bySlot["course-c1-thumbnail"] = upload("processing", "img-1");
    renderWithClient(<DetailsTab courseId="c1" />);
    await screen.findByLabelText("Title");
    expect(api.PATCH).not.toHaveBeenCalled();
    await act(async () => void (await uploads.options["course-c1-thumbnail"].onReady?.("img-1", null)));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}", { params: { path: { id: "c1" } }, body: { thumbnailAssetId: "img-1" } }));
  });

  it("is read-only while the course is in review", async () => {
    data = course({ status: "IN_REVIEW" });
    routes((body) => ok({ ...data, ...body }));
    renderWithClient(<DetailsTab courseId="c1" />);
    expect(await screen.findByLabelText("Title")).toBeDisabled();
    expect(screen.getByLabelText("Description")).toBeDisabled();
    expect(screen.getByLabelText("Level")).toBeDisabled();
    expect(screen.queryByLabelText(/Upload thumbnail|Replace thumbnail/)).not.toBeInTheDocument();
  });
});
