import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), PUT: vi.fn(), DELETE: vi.fn() }));
vi.mock("@/lib/api", async () => ({ ...(await vi.importActual<typeof import("@/lib/api")>("@/lib/api")), api }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "ada" } } }) }));

// One mock per upload slot: the tests decide what the engine would report.
type UploadOptions = { slot: string; onReady?: (assetId: string, urls: null) => unknown };
const uploads = vi.hoisted(() => ({ bySlot: {} as Record<string, unknown>, idle: null as unknown, options: {} as Record<string, UploadOptions> }));
vi.mock("@/lib/upload", () => ({
  useUpload: (o: UploadOptions) => {
    uploads.options[o.slot] = o;
    return uploads.bySlot[o.slot] ?? uploads.idle;
  },
}));

// Captures each DndContext's drop handler, so a drop can be simulated without a pointer.
const dnd = vi.hoisted(() => ({ drops: {} as Record<string, (e: unknown) => void> }));
vi.mock("@dnd-kit/core", async () => {
  const actual = await vi.importActual<typeof import("@dnd-kit/core")>("@dnd-kit/core");
  return {
    ...actual,
    DndContext: (props: React.ComponentProps<typeof actual.DndContext>) => {
      dnd.drops[props.id ?? ""] = props.onDragEnd as (e: unknown) => void;
      return <actual.DndContext {...props} />;
    },
  };
});

import { CurriculumTab } from "./curriculum-tab";
import { course, curriculum, fail, gone, lesson, ok, renderWithClient, section, upload, wire, type Handler } from "@/test/studio-support";

let courseData = course();
let tree = curriculum();

const drop = (id: string, active: string, over: string) => act(() => dnd.drops[id]({ active: { id: active }, over: { id: over } }));
const sectionBox = (name: string) => screen.getByRole("listitem", { name: `Section ${name}` });

function routes(extra: Record<string, Handler> = {}) {
  wire(api, {
    "GET /v1/studio/courses/{id}": () => ok(courseData),
    "GET /v1/studio/courses/{id}/curriculum": () => ok(tree),
    ...extra,
  });
}

beforeEach(() => {
  courseData = course();
  tree = curriculum();
  uploads.idle = upload("idle");
  uploads.bySlot = {};
  uploads.options = {};
  dnd.drops = {};
  routes();
});

describe("curriculum: structure", () => {
  it("shows every section with its lessons", async () => {
    renderWithClient(<CurriculumTab courseId="c1" />);
    const basics = await screen.findByRole("listitem", { name: "Section Basics" });
    expect(within(basics).getByRole("listitem", { name: "Lesson Intro" })).toBeInTheDocument();
    expect(within(basics).getByRole("listitem", { name: "Lesson Read me" })).toBeInTheDocument();
    expect(within(sectionBox("Advanced")).getByRole("listitem", { name: "Lesson Check" })).toBeInTheDocument();
  });

  it("adds a section", async () => {
    routes({ "POST /v1/studio/courses/{id}/sections": () => ok(section("s3", "Setup", []), 201) });
    renderWithClient(<CurriculumTab courseId="c1" />);
    await userEvent.type(await screen.findByLabelText("New section"), "Setup");
    await userEvent.click(screen.getByRole("button", { name: "Add section" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/studio/courses/{id}/sections", { params: { path: { id: "c1" } }, body: { title: "Setup" } }));
  });

  it("renames a section when the title field loses focus", async () => {
    routes({ "PATCH /v1/studio/courses/{id}/sections/{sectionId}": () => ok(section("s1", "Foundations", [])) });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const box = await screen.findByRole("listitem", { name: "Section Basics" });
    const input = within(box).getByLabelText("Section title");
    await userEvent.clear(input);
    await userEvent.type(input, "Foundations");
    await userEvent.tab();
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}/sections/{sectionId}", { params: { path: { id: "c1", sectionId: "s1" } }, body: { title: "Foundations" } }));
    expect(await within(box).findByText("Saved")).toBeInTheDocument();
  });

  it("deletes a section only after confirming", async () => {
    routes({ "DELETE /v1/studio/courses/{id}/sections/{sectionId}": () => gone() });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const box = await screen.findByRole("listitem", { name: "Section Basics" });
    await userEvent.click(within(box).getByRole("button", { name: "Delete section Basics" }));
    expect(api.DELETE).not.toHaveBeenCalled();
    await userEvent.click(within(within(box).getByRole("group", { name: "Delete section Basics" })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(api.DELETE).toHaveBeenCalledWith("/v1/studio/courses/{id}/sections/{sectionId}", { params: { path: { id: "c1", sectionId: "s1" } } }));
  });

  it("adds a lesson of the chosen kind to a section", async () => {
    routes({ "POST /v1/studio/courses/{id}/lessons": () => ok(lesson("l9", "s2", { title: "Notes" }), 201) });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const box = await screen.findByRole("listitem", { name: "Section Advanced" });
    await userEvent.type(within(box).getByLabelText("New lesson"), "Notes");
    await userEvent.selectOptions(within(box).getByLabelText("Type"), "ARTICLE");
    await userEvent.click(within(box).getByRole("button", { name: "Add lesson" }));
    await waitFor(() => expect(api.POST).toHaveBeenCalledWith("/v1/studio/courses/{id}/lessons", { params: { path: { id: "c1" } }, body: { sectionId: "s2", title: "Notes", type: "ARTICLE" } }));
  });

  it("renames a lesson and toggles free preview", async () => {
    routes({ "PATCH /v1/studio/courses/{id}/lessons/{lessonId}": () => ok(lesson("l2", "s1")) });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const row = await screen.findByRole("listitem", { name: "Lesson Read me" });
    await userEvent.click(within(row).getByRole("switch", { name: "Free preview for Read me" }));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}/lessons/{lessonId}", { params: { path: { id: "c1", lessonId: "l2" } }, body: { isFreePreview: true } }));
    await userEvent.click(within(row).getByRole("button", { name: "Edit" }));
    const title = within(row).getByLabelText("Lesson title");
    await userEvent.clear(title);
    await userEvent.type(title, "Start here");
    await userEvent.tab();
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}/lessons/{lessonId}", { params: { path: { id: "c1", lessonId: "l2" } }, body: { title: "Start here" } }));
  });

  it("deletes a lesson after confirming", async () => {
    routes({ "DELETE /v1/studio/courses/{id}/lessons/{lessonId}": () => gone() });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const row = await screen.findByRole("listitem", { name: "Lesson Read me" });
    await userEvent.click(within(row).getByRole("button", { name: "Delete lesson Read me" }));
    await userEvent.click(within(within(row).getByRole("group", { name: "Delete lesson Read me" })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(api.DELETE).toHaveBeenCalledWith("/v1/studio/courses/{id}/lessons/{lessonId}", { params: { path: { id: "c1", lessonId: "l2" } } }));
  });
});

describe("curriculum: media lessons attach only READY assets", () => {
  const ready = (slot: string, assetId: string) => act(async () => void (await uploads.options[slot].onReady?.(assetId, null)));

  it("a video is attached when the engine reports it READY, and not while it is processing", async () => {
    routes({ "PATCH /v1/studio/courses/{id}/lessons/{lessonId}": () => ok(lesson("l1", "s1", { type: "VIDEO", videoAssetId: "asset-1" })) });
    uploads.bySlot["lesson-l1-video"] = upload("processing", "asset-1");
    renderWithClient(<CurriculumTab courseId="c1" />);
    const row = await screen.findByRole("listitem", { name: "Lesson Intro" });
    await userEvent.click(within(row).getByRole("button", { name: "Edit" }));
    expect(await within(row).findByText(/processing your file/i)).toBeInTheDocument();
    expect(api.PATCH).not.toHaveBeenCalled();

    await ready("lesson-l1-video", "asset-1");
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}/lessons/{lessonId}", { params: { path: { id: "c1", lessonId: "l1" } }, body: { videoAssetId: "asset-1" } }));
    expect(api.PATCH).toHaveBeenCalledTimes(1);
  });

  it("a video is attached even when the lesson's editor was closed before processing ended", async () => {
    routes({ "PATCH /v1/studio/courses/{id}/lessons/{lessonId}": () => ok(lesson("l1", "s1", { type: "VIDEO", videoAssetId: "asset-1" })) });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const row = await screen.findByRole("listitem", { name: "Lesson Intro" });
    await userEvent.click(within(row).getByRole("button", { name: "Edit" }));
    await within(row).findByLabelText("Upload video");
    const onReady = uploads.options["lesson-l1-video"].onReady!;
    await userEvent.click(within(row).getByRole("button", { name: /^(Close|Done|Edit)/ }));
    await waitFor(() => expect(within(row).queryByLabelText("Upload video")).not.toBeInTheDocument());
    await act(async () => void (await onReady("asset-1", null)));
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}/lessons/{lessonId}", { params: { path: { id: "c1", lessonId: "l1" } }, body: { videoAssetId: "asset-1" } }));
  });

  it("a resource file is attached once READY", async () => {
    routes({ "PATCH /v1/studio/courses/{id}/lessons/{lessonId}": () => ok(lesson("l3", "s2", { type: "RESOURCE", resourceAssetId: "asset-9" })) });
    uploads.bySlot["lesson-l3-resource"] = upload("uploading");
    renderWithClient(<CurriculumTab courseId="c1" />);
    const row = await screen.findByRole("listitem", { name: "Lesson Slides" });
    await userEvent.click(within(row).getByRole("button", { name: "Edit" }));
    expect(await within(row).findByRole("progressbar")).toBeInTheDocument();
    expect(api.PATCH).not.toHaveBeenCalled();
    await ready("lesson-l3-resource", "asset-9");
    await waitFor(() => expect(api.PATCH).toHaveBeenCalledWith("/v1/studio/courses/{id}/lessons/{lessonId}", { params: { path: { id: "c1", lessonId: "l3" } }, body: { resourceAssetId: "asset-9" } }));
  });

  it("a failed upload attaches nothing", async () => {
    uploads.bySlot["lesson-l1-video"] = upload("failed");
    renderWithClient(<CurriculumTab courseId="c1" />);
    const row = await screen.findByRole("listitem", { name: "Lesson Intro" });
    await userEvent.click(within(row).getByRole("button", { name: "Edit" }));
    await within(row).findByLabelText("Upload video");
    expect(api.PATCH).not.toHaveBeenCalled();
  });
});

describe("curriculum: article text", () => {
  it("shows every Markdown issue the API found, by line", async () => {
    routes({
      "PATCH /v1/studio/courses/{id}/lessons/{lessonId}": () =>
        fail(422, "MARKDOWN_UNSAFE", { issues: [{ line: 2, kind: "html", value: "<script>" }, { line: 5, kind: "link", value: "javascript:alert(1)" }] }),
    });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const row = await screen.findByRole("listitem", { name: "Lesson Read me" });
    await userEvent.click(within(row).getByRole("button", { name: "Edit" }));
    const body = within(row).getByLabelText("Article");
    await userEvent.clear(body);
    await userEvent.type(body, "text");
    await userEvent.tab();
    const items = await within(row).findAllByText(/^Line \d/);
    expect(items.map((i) => i.textContent)).toEqual([expect.stringContaining("Line 2: raw HTML is not allowed"), expect.stringContaining("Line 5: this link is not allowed")]);
    expect(within(row).getByText("<script>")).toBeInTheDocument();
    expect(within(row).getByText(/Not saved/)).toBeInTheDocument();
  });
});

describe("curriculum: reordering", () => {
  const putOrder = () => api.PUT.mock.calls.find((c) => c[0] === "/v1/studio/courses/{id}/order")?.[1];

  it("drags a section and saves every section and lesson once", async () => {
    routes({ "PUT /v1/studio/courses/{id}/order": () => ok({ sections: [tree.sections[1], tree.sections[0]] }) });
    renderWithClient(<CurriculumTab courseId="c1" />);
    await screen.findByRole("listitem", { name: "Section Basics" });
    await drop("sections", "s2", "s1");
    expect(await screen.findByText("Unsaved order")).toBeInTheDocument();
    const names = screen.getAllByRole("listitem").filter((li) => li.getAttribute("aria-label")?.startsWith("Section ")).map((li) => li.getAttribute("aria-label"));
    expect(names).toEqual(["Section Advanced", "Section Basics"]);
    await userEvent.click(screen.getByRole("button", { name: "Save order" }));
    await waitFor(() => expect(putOrder()).toBeDefined());
    expect(putOrder()).toEqual({
      params: { path: { id: "c1" } },
      body: { expectedVersion: "v1", sections: [{ id: "s2", lessonIds: ["l3", "l4"] }, { id: "s1", lessonIds: ["l1", "l2"] }] },
    });
    expect(await screen.findByText("Order saved")).toBeInTheDocument();
  });

  it("drags a lesson within its section", async () => {
    routes({ "PUT /v1/studio/courses/{id}/order": () => ok(tree) });
    renderWithClient(<CurriculumTab courseId="c1" />);
    await screen.findByRole("listitem", { name: "Section Basics" });
    await drop("lessons-s1", "l1", "l2");
    await userEvent.click(screen.getByRole("button", { name: "Save order" }));
    await waitFor(() => expect(putOrder()).toBeDefined());
    expect((putOrder() as { body: { sections: unknown[] } }).body.sections[0]).toEqual({ id: "s1", lessonIds: ["l2", "l1"] });
  });

  it("reorders from the keyboard with the move buttons, across a section edge too", async () => {
    routes({ "PUT /v1/studio/courses/{id}/order": () => ok(tree) });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const intro = await screen.findByRole("listitem", { name: "Lesson Intro" });
    expect(within(intro).getByRole("button", { name: "Reorder lesson Intro" })).toHaveAttribute("aria-roledescription", "sortable");
    expect(screen.getByRole("button", { name: "Save order" })).toBeDisabled();
    // The last lesson of Basics moves down into Advanced.
    await userEvent.click(within(screen.getByRole("listitem", { name: "Lesson Read me" })).getByRole("button", { name: "Move lesson Read me down" }));
    await userEvent.click(screen.getByRole("button", { name: "Save order" }));
    await waitFor(() => expect(putOrder()).toBeDefined());
    const body = (putOrder() as { body: { sections: { id: string; lessonIds: string[] }[] } }).body;
    expect(body.sections).toEqual([
      { id: "s1", lessonIds: ["l1"] },
      { id: "s2", lessonIds: ["l2", "l3", "l4"] },
    ]);
    const all = body.sections.flatMap((s) => s.lessonIds);
    expect(new Set(all).size).toBe(all.length);
    expect(all).toHaveLength(4);
  });

  it("sends the version the arrangement was built from, even if the page refetches a newer one meanwhile", async () => {
    let otherTabSaved = false;
    routes({
      "GET /v1/studio/courses/{id}/curriculum": () => ok(curriculum(otherTabSaved ? "v2" : "v1")),
      "PUT /v1/studio/courses/{id}/order": () => fail(409, "ORDER_STALE"),
    });
    const view = renderWithClient(<CurriculumTab courseId="c1" />);
    await screen.findByRole("listitem", { name: "Section Basics" });
    await drop("sections", "s2", "s1");
    // another tab saved; this tab's data refreshes (focus refetch) while the draft is still the old arrangement
    otherTabSaved = true;
    await act(async () => {
      await view.client.invalidateQueries({ queryKey: ["studio", "course", "c1", "curriculum"] });
    });
    await userEvent.click(screen.getByRole("button", { name: "Save order" }));
    await waitFor(() => expect(api.PUT).toHaveBeenCalledTimes(1));
    expect((api.PUT.mock.calls[0][1] as { body: { expectedVersion: string } }).body.expectedVersion).toBe("v1");
  });

  it("when the server answers ORDER_STALE, reloads the curriculum with a message and keeps nothing of the old arrangement", async () => {
    let fetched = 0;
    routes({
      "GET /v1/studio/courses/{id}/curriculum": () => {
        fetched += 1;
        // the other tab put "Advanced" first and added a section
        return ok(fetched === 1 ? tree : { version: "v2", sections: [tree.sections[1], tree.sections[0], section("s9", "Added elsewhere", [])] });
      },
      "PUT /v1/studio/courses/{id}/order": () => fail(409, "ORDER_STALE"),
    });
    renderWithClient(<CurriculumTab courseId="c1" />);
    await screen.findByRole("listitem", { name: "Section Basics" });
    await userEvent.click(within(sectionBox("Basics")).getByRole("button", { name: "Move section Basics down" }));
    await userEvent.click(screen.getByRole("button", { name: "Save order" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/changed somewhere else.*reloaded/i);
    expect(await screen.findByRole("listitem", { name: "Section Added elsewhere" })).toBeInTheDocument();
    const names = screen.getAllByRole("listitem").filter((li) => li.getAttribute("aria-label")?.startsWith("Section ")).map((li) => li.getAttribute("aria-label"));
    expect(names).toEqual(["Section Advanced", "Section Basics", "Section Added elsewhere"]);
    expect(screen.getByRole("button", { name: "Save order" })).toBeDisabled();
    expect(api.PUT).toHaveBeenCalledTimes(1);
  });
});

describe("curriculum: a course in review", () => {
  it("is read-only: no editing controls, nothing that could fail to save", async () => {
    courseData = course({ status: "IN_REVIEW" });
    renderWithClient(<CurriculumTab courseId="c1" />);
    const row = await screen.findByRole("listitem", { name: "Lesson Intro" });
    expect(screen.queryByRole("button", { name: "Save order" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add section" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add lesson" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Delete/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Reorder|^Move/ })).not.toBeInTheDocument();
    expect(screen.getAllByLabelText("Section title")[0]).toBeDisabled();
    expect(within(row).getByRole("switch", { name: "Free preview for Intro" })).toBeDisabled();
    expect(api.PATCH).not.toHaveBeenCalled();
    expect(api.PUT).not.toHaveBeenCalled();
  });
});
