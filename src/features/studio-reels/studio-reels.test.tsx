import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = { GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() };
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => api.GET(...a), POST: (...a: unknown[]) => api.POST(...a), PATCH: (...a: unknown[]) => api.PATCH(...a), DELETE: (...a: unknown[]) => api.DELETE(...a) } };
});
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }), usePathname: () => "/studio/reels" }));
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { userId: "me", handle: "maya" } } }) }));
const upload = { state: "idle" as string, assetId: null as string | null, reset: vi.fn() };
vi.mock("@/lib/upload", () => ({ useUpload: () => ({ ...upload, start: vi.fn(), cancel: vi.fn(), progress: 0, error: null, urls: null }) }));
vi.mock("@/components/upload-field", () => ({ UploadField: () => <p>upload field</p> }));

import { LinkPicker } from "./link-picker";
import { NewReelForm } from "./new-reel-form";
import { POLL_SETTLING_MS } from "./queries";
import { ReelEditor } from "./reel-editor";
import { ReelList } from "./reel-list";
import { statusOf } from "./status";
import type { StudioReel } from "./types";

const ok = (data: unknown, status = 200) => ({ data, response: { status } });
const fail = (status: number, code: string) => ({ error: { error: { code, message: "m", details: null }, requestId: "r" }, response: { status } });
const reel = (id: string, over: Partial<StudioReel> = {}): StudioReel => ({
  id,
  status: "PUBLISHED",
  caption: `Caption ${id}`,
  hashtags: [],
  commentsEnabled: true,
  publishedAt: "2026-11-13T09:00:00.000Z",
  createdAt: "2026-11-13T08:00:00.000Z",
  failureReason: null,
  creator: { id: "me", handle: "maya", displayName: "Maya", avatar: null },
  media: { hls: `https://media.test/${id}.m3u8`, poster: null },
  counts: { likes: 3, comments: 2, saves: 1, shares: 0, views: 40 },
  course: null,
  gig: null,
  likedByMe: false,
  savedByMe: false,
  ...over,
});
const analytics = {
  range: { from: "2026-11-01", to: "2026-11-13" },
  totals: { views: 1200, uniqueViewers: 800, watchSec: 5000, avgWatchPct: 61.4, linkClicks: 25, newFollowers: 4 },
  live: { likes: 90, comments: 12, saves: 7, shares: 3 },
  upgradeRequired: true,
};

let published: StudioReel[] | (() => StudioReel[]) = [];
let byId: Record<string, StudioReel | (() => unknown)> = {};

function setup(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  // Radix switches measure themselves with a ResizeObserver, which jsdom does not have.
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  Object.values(api).forEach((m) => m.mockReset());
  push.mockReset();
  upload.state = "idle";
  upload.assetId = null;
  upload.reset = vi.fn();
  published = [];
  byId = {};
  api.GET.mockImplementation(async (path: string, opts: { params?: { path?: { id?: string } } }) => {
    if (path === "/v1/studio/reels") return ok({ items: typeof published === "function" ? published() : published, nextCursor: null });
    if (path === "/v1/studio/reels/analytics") return ok(analytics);
    if (path === "/v1/studio/reels/{id}/analytics") return ok({ ...analytics, reelId: opts.params!.path!.id, newFollowersScope: "creator" });
    if (path === "/v1/reels/{id}") {
      const found = byId[opts.params!.path!.id!];
      if (!found) return fail(404, "REEL_NOT_FOUND");
      return typeof found === "function" ? found() : ok(found);
    }
    if (path === "/v1/studio/courses") return ok({ items: [], nextCursor: null });
    if (path === "/v1/studio/gigs") return ok({ items: [], nextCursor: null });
    throw new Error(`Unplanned call ${path}`);
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("status", () => {
  it("names every state a reel can be in", () => {
    expect(statusOf({ status: "PROCESSING", failureReason: null }).label).toBe("Processing");
    expect(statusOf({ status: "PUBLISHED", failureReason: null }).label).toBe("Published");
    expect(statusOf({ status: "LIMIT_REACHED", failureReason: null }).label).toBe("Held by daily limit");
    expect(statusOf({ status: "LIMIT_REACHED", failureReason: "POSTING_RESTRICTED" }).label).toBe("On hold");
    expect(statusOf({ status: "FAILED", failureReason: "DURATION_EXCEEDED" }).detail).toBe("The video could not be processed: it is longer than a reel can be.");
  });

  it("puts a failure code into plain words, and never shows an unknown code", () => {
    expect(statusOf({ status: "FAILED", failureReason: "PROCESSING_ERROR" }).detail).toBe("The video could not be processed: something went wrong while preparing it. Upload it again as a new reel.");
    expect(statusOf({ status: "FAILED", failureReason: "NO_VIDEO_STREAM" }).detail).toContain("no video");
    for (const code of ["SOMETHING_NEW", "", null]) {
      expect(statusOf({ status: "FAILED", failureReason: code }).detail).toBe("The video could not be processed. Upload it again as a new reel.");
    }
  });
});

describe("ReelList", () => {
  it("shows the totals and each published reel with its numbers", async () => {
    published = [reel("a"), reel("b", { createdAt: "2026-11-12T08:00:00.000Z" })];
    setup(<ReelList />);
    expect(await screen.findByText("Caption a")).toBeInTheDocument();
    expect(screen.getByText("Caption b")).toBeInTheDocument();
    expect(await screen.findByText("1,200")).toBeInTheDocument(); // total views
    expect(screen.getByText("61%")).toBeInTheDocument();
    expect(screen.getByText(/Daily charts and top reels come with/)).toBeInTheDocument();
    expect(screen.getAllByText(/40 views/)).toHaveLength(2);
    expect(screen.getByRole("link", { name: "New reel" })).toHaveAttribute("href", "/studio/reels/new");
  });

  it("opens the analytics of one reel", async () => {
    published = [reel("a")];
    setup(<ReelList />);
    await userEvent.click(await screen.findByRole("button", { name: "Analytics" }));
    await waitFor(() => expect(api.GET).toHaveBeenCalledWith("/v1/studio/reels/{id}/analytics", expect.objectContaining({ params: expect.objectContaining({ path: { id: "a" } }) })));
    expect(await screen.findAllByText("Course link taps")).toHaveLength(2);
  });

  it("says when there are no reels yet", async () => {
    setup(<ReelList />);
    expect(await screen.findByText("No reels yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Post your first reel" })).toBeInTheDocument();
  });

  it("holds a reel at the daily limit, says so, and publishes it when the day allows", async () => {
    published = [reel("held1", { status: "LIMIT_REACHED", publishedAt: null, caption: "Held reel" })];
    api.POST.mockResolvedValueOnce(fail(403, "ENTITLEMENT_LIMIT_REACHED"));
    api.POST.mockImplementationOnce(async () => {
      published = [reel("held1", { caption: "Held reel" })];
      return ok(published[0]);
    });
    setup(<ReelList />);
    expect(await screen.findByText("Held by daily limit")).toBeInTheDocument();
    expect(screen.getByText(/saved and can go live after midnight/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Publish now" }));
    expect(api.POST).toHaveBeenCalledWith("/v1/reels/{id}/publish", { params: { path: { id: "held1" } } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/daily reel limit/);
    expect(screen.getByText("Held by daily limit")).toBeInTheDocument();

    // Midnight passes; the second try goes through.
    await userEvent.click(screen.getByRole("button", { name: "Publish now" }));
    await waitFor(() => expect(screen.getByText("Published")).toBeInTheDocument());
    expect(screen.queryByText("Held by daily limit")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish now" })).not.toBeInTheDocument();
  });

  it("turns a processing reel into a published one by itself", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
    let calls = 0;
    published = () => [++calls < 2 ? reel("p1", { status: "PROCESSING", media: null, publishedAt: null, caption: "Fresh" }) : reel("p1", { caption: "Fresh" })];
    setup(<ReelList />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(50)));
    expect(screen.getByText("Processing")).toBeInTheDocument();
    expect(screen.getByText(/goes live by itself/)).toBeInTheDocument();
    await act(async () => void (await vi.advanceTimersByTimeAsync(POLL_SETTLING_MS + 50)));
    expect(screen.getByText("Published")).toBeInTheDocument();
    expect(screen.queryByText("Processing")).not.toBeInTheDocument();
  });

  it("shows a failed reel with the reason", async () => {
    published = [reel("f1", { status: "FAILED", media: null, publishedAt: null, failureReason: "DURATION_EXCEEDED", caption: "Too long" })];
    setup(<ReelList />);
    expect(await screen.findByText("Failed")).toBeInTheDocument();
    expect(screen.getByText(/longer than a reel can be/)).toBeInTheDocument();
    expect(screen.queryByText(/DURATION_EXCEEDED/)).not.toBeInTheDocument();
  });

  it("lists reels in every state the API returns, newest first, however they were posted", async () => {
    published = [
      reel("n", { status: "PROCESSING", media: null, publishedAt: null, caption: "Newest" }),
      reel("m", { status: "LIMIT_REACHED", publishedAt: null, caption: "Middle" }),
      reel("o", { caption: "Oldest" }),
    ];
    setup(<ReelList />);
    await screen.findByText("Newest");
    const order = screen.getAllByText(/^(Newest|Middle|Oldest)$/).map((e) => e.textContent);
    expect(order).toEqual(["Newest", "Middle", "Oldest"]);
    expect(api.GET).toHaveBeenCalledWith("/v1/studio/reels", expect.anything());
  });
});

describe("LinkPicker", () => {
  it("offers only my published courses and my live gigs", async () => {
    api.GET.mockImplementation(async (path: string) => {
      if (path === "/v1/studio/courses") {
        return ok({
          items: [
            { id: "c1", title: "Published course", status: "PUBLISHED", ownerType: "USER", ownerId: "me" },
            { id: "c2", title: "Draft course", status: "DRAFT", ownerType: "USER", ownerId: "me" },
            { id: "c3", title: "Course in review", status: "IN_REVIEW", ownerType: "USER", ownerId: "me" },
            { id: "c4", title: "Archived course", status: "ARCHIVED", ownerType: "USER", ownerId: "me" },
            { id: "c5", title: "Organisation course", status: "PUBLISHED", ownerType: "ORG", ownerId: "org1" },
          ],
          nextCursor: null,
        });
      }
      if (path === "/v1/studio/gigs") {
        return ok({
          items: [
            { id: "g1", title: "Live gig", status: "ACTIVE" },
            { id: "g2", title: "Paused gig", status: "PAUSED" },
            { id: "g3", title: "Draft gig", status: "DRAFT" },
          ],
          nextCursor: null,
        });
      }
      throw new Error(path);
    });
    setup(<LinkPicker value="" onChange={() => undefined} />);
    const select = await screen.findByRole("combobox", { name: /Link to a course or gig/ });
    await waitFor(() => expect(within(select).getAllByRole("option").length).toBeGreaterThan(1));
    const options = within(select).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["No link", "Published course", "Live gig"]);
  });

  it("still offers the courses when the member has no gig access", async () => {
    api.GET.mockImplementation(async (path: string) => {
      if (path === "/v1/studio/courses") return ok({ items: [{ id: "c1", title: "Published course", status: "PUBLISHED", ownerType: "USER", ownerId: "me" }], nextCursor: null });
      return fail(403, "FORBIDDEN");
    });
    setup(<LinkPicker value="" onChange={() => undefined} />);
    expect(await screen.findByRole("option", { name: "Published course" })).toBeInTheDocument();
  });

  it("keeps a link the reel already has even when it is no longer offered", async () => {
    setup(<LinkPicker value="course:old" onChange={() => undefined} current={{ course: { id: "old", slug: "old", title: "Old course", pricePaise: "0", thumbnail: null }, gig: null }} />);
    expect(await screen.findByRole("option", { name: "Old course (current)" })).toBeInTheDocument();
  });
});

describe("NewReelForm", () => {
  it("cannot post before the video is uploaded, then posts it with caption, link and comments setting", async () => {
    api.GET.mockImplementation(async (path: string) => {
      if (path === "/v1/studio/courses") return ok({ items: [{ id: "c1", title: "Published course", status: "PUBLISHED", ownerType: "USER", ownerId: "me" }], nextCursor: null });
      return ok({ items: [], nextCursor: null });
    });
    api.POST.mockResolvedValue(ok(reel("new1", { status: "PROCESSING", media: null }), 201));
    const view = setup(<NewReelForm />);
    expect(screen.getByRole("button", { name: "Post reel" })).toBeDisabled();

    upload.state = "processing";
    upload.assetId = "asset-1";
    view.rerender(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <NewReelForm />
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "Post reel" })).toBeEnabled());
    expect(screen.getByRole("status")).toHaveTextContent(/you can post now/);

    await userEvent.type(screen.getByRole("textbox", { name: "Caption" }), "  Hello #world  ");
    await userEvent.selectOptions(await screen.findByRole("combobox"), "course:c1");
    await userEvent.click(screen.getByRole("switch", { name: /Allow comments/ }));
    await userEvent.click(screen.getByRole("button", { name: "Post reel" }));

    expect(api.POST).toHaveBeenCalledWith("/v1/reels", { body: { mediaAssetId: "asset-1", caption: "Hello #world", commentsEnabled: false, linkedCourseId: "c1" } });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/reels/new1"));
    expect(upload.reset).toHaveBeenCalled();
  });

  it("shows why a reel could not be posted and stays on the page", async () => {
    upload.state = "ready";
    upload.assetId = "asset-1";
    api.POST.mockResolvedValue(fail(422, "MEDIA_NOT_USABLE"));
    setup(<NewReelForm />);
    await userEvent.click(await screen.findByRole("button", { name: "Post reel" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(/cannot be used for a reel/);
    expect(push).not.toHaveBeenCalled();
  });
});

describe("ReelEditor", () => {
  it("saves a changed caption, a new link and the comments setting, clearing the other link", async () => {
    byId.r1 = reel("r1", { gig: { id: "g1", slug: "logo", title: "Logo design", startingPricePaise: null, cover: null } });
    api.GET.mockImplementation(async (path: string, opts: { params?: { path?: { id?: string } } }) => {
      if (path === "/v1/reels/{id}") return ok(byId.r1);
      if (path === "/v1/studio/reels/{id}/analytics") return ok({ ...analytics, reelId: "r1", newFollowersScope: "creator" });
      if (path === "/v1/studio/courses") return ok({ items: [{ id: "c1", title: "Published course", status: "PUBLISHED", ownerType: "USER", ownerId: "me" }], nextCursor: null });
      if (path === "/v1/studio/gigs") return ok({ items: [{ id: "g1", title: "Logo design", status: "ACTIVE" }], nextCursor: null });
      throw new Error(`${path} ${JSON.stringify(opts)}`);
    });
    api.PATCH.mockResolvedValue(ok(reel("r1", { caption: "New words", commentsEnabled: false, course: { id: "c1", slug: "pc", title: "Published course", pricePaise: "0", thumbnail: null } })));
    setup(<ReelEditor id="r1" />);
    const caption = await screen.findByRole("textbox", { name: "Caption" });
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await userEvent.clear(caption);
    await userEvent.type(caption, "New words");
    await waitFor(() => expect(screen.getByRole("option", { name: "Published course" })).toBeInTheDocument());
    await userEvent.selectOptions(screen.getByRole("combobox"), "course:c1");
    await userEvent.click(screen.getByRole("switch", { name: "Allow comments" }));
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(api.PATCH).toHaveBeenCalledWith("/v1/reels/{id}", { params: { path: { id: "r1" } }, body: { caption: "New words", commentsEnabled: false, linkedCourseId: "c1", linkedGigId: null } });
    expect(await screen.findByText("Saved")).toBeInTheDocument();
  });

  it("is clean again after saving a caption with trailing spaces", async () => {
    byId.r1 = reel("r1", { caption: "Old" });
    api.GET.mockImplementation(async (path: string) => {
      if (path === "/v1/reels/{id}") return ok(byId.r1);
      if (path === "/v1/studio/reels/{id}/analytics") return ok({ ...analytics, reelId: "r1", newFollowersScope: "creator" });
      if (path === "/v1/studio/courses") return ok({ items: [], nextCursor: null });
      if (path === "/v1/studio/gigs") return ok({ items: [], nextCursor: null });
      throw new Error(path);
    });
    api.PATCH.mockImplementation(async () => {
      byId.r1 = reel("r1", { caption: "New words" });
      return ok(byId.r1);
    });
    setup(<ReelEditor id="r1" />);
    const caption = await screen.findByRole("textbox", { name: "Caption" });
    await userEvent.clear(caption);
    await userEvent.type(caption, "New words ");
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(api.PATCH).toHaveBeenCalledWith("/v1/reels/{id}", expect.objectContaining({ body: expect.objectContaining({ caption: "New words" }) }));
    expect(await screen.findByText("Saved")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("does not offer Save for a change that is only trailing spaces", async () => {
    byId.r1 = reel("r1", { caption: "Same" });
    api.GET.mockImplementation(async (path: string) => {
      if (path === "/v1/reels/{id}") return ok(byId.r1);
      if (path === "/v1/studio/reels/{id}/analytics") return ok({ ...analytics, reelId: "r1", newFollowersScope: "creator" });
      return ok({ items: [], nextCursor: null });
    });
    setup(<ReelEditor id="r1" />);
    const caption = await screen.findByRole("textbox", { name: "Caption" });
    await userEvent.type(caption, "  ");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
  });

  it("offers Publish for a held reel and no edit form for a failed one", async () => {
    byId.h1 = reel("h1", { status: "LIMIT_REACHED", publishedAt: null });
    const { unmount } = setup(<ReelEditor id="h1" />);
    expect(await screen.findByRole("button", { name: "Publish now" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Caption" })).toBeInTheDocument();
    unmount();
    byId.f1 = reel("f1", { status: "FAILED", media: null, failureReason: "VIDEO_TOO_LONG" });
    setup(<ReelEditor id="f1" />);
    expect(await screen.findByText("Failed")).toBeInTheDocument();
    expect(screen.queryByRole("textbox", { name: "Caption" })).not.toBeInTheDocument();
  });

  it("deletes after asking again and goes back to the list", async () => {
    byId.r1 = reel("r1");
    api.DELETE.mockResolvedValue({ data: undefined, response: { status: 204 } });
    setup(<ReelEditor id="r1" />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete reel" }));
    expect(api.DELETE).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(api.DELETE).toHaveBeenCalledWith("/v1/reels/{id}", { params: { path: { id: "r1" } } });
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/reels"));
  });

  it("says when the reel is not there", async () => {
    setup(<ReelEditor id="nope" />);
    expect(await screen.findByText("Reel not found")).toBeInTheDocument();
  });
});
