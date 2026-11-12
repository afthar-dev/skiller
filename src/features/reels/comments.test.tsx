import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";
import type { ReelComment } from "./types";

const api = { GET: vi.fn(), POST: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() };
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { GET: (...a: unknown[]) => api.GET(...a), POST: (...a: unknown[]) => api.POST(...a), PATCH: (...a: unknown[]) => api.PATCH(...a), DELETE: (...a: unknown[]) => api.DELETE(...a) } };
});
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const session: { status: "signedIn" | "signedOut"; me: { profile: { userId: string } } | null } = { status: "signedIn", me: { profile: { userId: "viewer" } } };
vi.mock("@/features/auth", () => ({ useSession: () => session }));

import { hideCreator, resetAvailability } from "./availability";
import { CommentsBody } from "./comments";
import { resetEngagement } from "./engagement";

const ok = (data: unknown, status = 200) => ({ data, response: { status } });
const author = (handle: string, id = `a-${handle}`) => ({ id, handle, displayName: handle.toUpperCase(), avatar: null });
const comment = (id: string, over: Partial<ReelComment> = {}): ReelComment => ({
  id,
  reelId: "r1",
  parentId: null,
  body: `Comment ${id}`,
  status: "VISIBLE",
  author: author("ada"),
  replyCount: 0,
  createdAt: "2026-11-13T08:00:00.000Z",
  editedAt: null,
  mine: false,
  ...over,
});

let top: ReelComment[] = [];
let replies: Record<string, ReelComment[]> = {};

function render_(ui: React.ReactElement) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  session.status = "signedIn";
  session.me = { profile: { userId: "viewer" } };
  top = [];
  replies = {};
  resetAvailability();
  resetEngagement();
  api.GET.mockImplementation(async (path: string, opts: { params: { path: { commentId?: string } } }) =>
    path === "/v1/reels/{id}/comments" ? ok({ items: top, nextCursor: null }) : ok({ items: replies[opts.params.path.commentId!] ?? [], nextCursor: null }),
  );
});

describe("comments list", () => {
  it("shows comment text as plain text: no HTML, no links, line breaks kept", async () => {
    top = [comment("c1", { body: 'hi <b>there</b> <img src=x onerror="alert(1)">\nsecond line #notalink @ada' })];
    const { container } = render_(<CommentsBody reel={reel("r1")} />);
    const p = await screen.findByText(/hi <b>there<\/b>/);
    expect(p).toHaveClass("whitespace-pre-line");
    expect(p.textContent).toBe('hi <b>there</b> <img src=x onerror="alert(1)">\nsecond line #notalink @ada');
    expect(container.querySelector("b, img")).toBeNull();
    expect(within(p).queryByRole("link")).toBeNull();
  });

  it("shows a deleted comment that has replies as [deleted] and its replies stay", async () => {
    top = [comment("c1", { status: "DELETED", body: "", author: null, replyCount: 1 })];
    replies.c1 = [comment("c2", { parentId: "c1", body: "still here" })];
    render_(<CommentsBody reel={reel("r1")} />);
    expect(await screen.findByText("[deleted]")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "View 1 reply" }));
    expect(await screen.findByText("still here")).toBeInTheDocument();
  });

  it("says when comments are off and loads nothing", () => {
    render_(<CommentsBody reel={reel("r1", { commentsEnabled: false })} />);
    expect(screen.getByText("Comments are off")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(api.GET).not.toHaveBeenCalled();
  });

  it("asks a visitor to sign in to comment", async () => {
    session.status = "signedOut";
    session.me = null;
    top = [comment("c1")];
    render_(<CommentsBody reel={reel("r1")} />);
    await screen.findByText("Comment c1");
    expect(screen.getByRole("link", { name: "Sign in to comment" })).toHaveAttribute("href", "/sign-in?next=%2Freels%2Fr1");
    expect(screen.queryByRole("button", { name: /^Reply/ })).not.toBeInTheDocument();
  });
});

describe("posting and replying", () => {
  it("posts a comment and shows it at the top", async () => {
    top = [comment("c1")];
    api.POST.mockResolvedValue(ok(comment("c9", { body: "Nice one", mine: true, author: author("me") }), 201));
    render_(<CommentsBody reel={reel("r1")} />);
    await screen.findByText("Comment c1");
    const post = screen.getByRole("button", { name: "Post" });
    expect(post).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Add a comment" }), "  Nice one  ");
    await userEvent.click(post);
    expect(api.POST).toHaveBeenCalledWith("/v1/reels/{id}/comments", { params: { path: { id: "r1" } }, body: { body: "Nice one" } });
    const items = await screen.findAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Nice one");
    expect(screen.getByRole("textbox", { name: "Add a comment" })).toHaveValue("");
  });

  it("shows why a comment could not be posted", async () => {
    api.POST.mockResolvedValue({ error: { error: { code: "COMMENTS_DISABLED", message: "m", details: null }, requestId: "r" }, response: { status: 403 } });
    render_(<CommentsBody reel={reel("r1")} />);
    await userEvent.type(await screen.findByRole("textbox", { name: "Add a comment" }), "hello");
    await userEvent.click(screen.getByRole("button", { name: "Post" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The creator turned comments off for this reel.");
  });

  it("replies in the thread of the top-level comment, also when replying to a reply", async () => {
    top = [comment("c1", { replyCount: 1 })];
    replies.c1 = [comment("c2", { parentId: "c1", author: author("bob"), body: "first reply" })];
    api.POST.mockResolvedValue(ok(comment("c3", { parentId: "c1", body: "@bob thanks", mine: true, author: author("me") }), 201));
    render_(<CommentsBody reel={reel("r1")} />);
    await userEvent.click(await screen.findByRole("button", { name: "View 1 reply" }));
    await screen.findByText("first reply");
    await userEvent.click(screen.getByRole("button", { name: "Reply to @bob" }));
    const box = screen.getByRole("textbox", { name: "Reply to @bob" });
    expect(box).toHaveValue("@bob ");
    await userEvent.type(box, "thanks");
    await userEvent.click(screen.getByRole("button", { name: "Reply" }));
    expect(api.POST).toHaveBeenCalledWith("/v1/reels/{id}/comments", { params: { path: { id: "r1" } }, body: { body: "@bob thanks", parentId: "c1" } });
    expect(await screen.findByText("@bob thanks")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide replies" })).toBeInTheDocument();
  });
});

describe("edit and delete", () => {
  it("lets the author edit their comment", async () => {
    top = [comment("c1", { mine: true, body: "typo" })];
    api.PATCH.mockResolvedValue(ok(comment("c1", { mine: true, body: "fixed", editedAt: "2026-11-13T09:00:00.000Z" })));
    render_(<CommentsBody reel={reel("r1")} />);
    await userEvent.click(await screen.findByRole("button", { name: "Edit comment" }));
    const box = screen.getByRole("textbox", { name: "Edit your comment" });
    await userEvent.clear(box);
    await userEvent.type(box, "fixed");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(api.PATCH).toHaveBeenCalledWith("/v1/reels/{id}/comments/{commentId}", { params: { path: { id: "r1", commentId: "c1" } }, body: { body: "fixed" } });
    expect(await screen.findByText("fixed")).toBeInTheDocument();
    expect(screen.getByText(/edited/)).toBeInTheDocument();
  });

  it("lets the author delete their comment after asking again", async () => {
    top = [comment("c1", { mine: true }), comment("c2")];
    api.DELETE.mockResolvedValue({ data: undefined, response: { status: 204 } });
    render_(<CommentsBody reel={reel("r1")} />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete your comment" }));
    expect(api.DELETE).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(api.DELETE).toHaveBeenCalledWith("/v1/reels/{id}/comments/{commentId}", { params: { path: { id: "r1", commentId: "c1" } } });
    await waitFor(() => expect(screen.queryByText("Comment c1")).not.toBeInTheDocument());
    expect(screen.getByText("Comment c2")).toBeInTheDocument();
  });

  it("offers Edit only on your own comments, and Delete on any comment to the creator of the reel", async () => {
    top = [comment("c1", { author: author("zed") }), comment("c2", { mine: true })];
    const { unmount } = render_(<CommentsBody reel={reel("r1")} />);
    await screen.findByText("Comment c1");
    expect(screen.getAllByRole("button", { name: "Edit comment" })).toHaveLength(1);
    expect(screen.queryByRole("button", { name: "Delete comment by @zed" })).not.toBeInTheDocument();
    unmount();

    session.me = { profile: { userId: "u-r1" } }; // the creator of reel r1
    render_(<CommentsBody reel={reel("r1")} />);
    expect(await screen.findByRole("button", { name: "Delete comment by @zed" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit comment" })).toBeInTheDocument(); // their own comment only
    expect(screen.getAllByRole("button", { name: "Edit comment" })).toHaveLength(1);
  });

  it("keeps a top-level comment that has replies as [deleted] when it is removed", async () => {
    top = [comment("c1", { mine: true, replyCount: 2 })];
    api.DELETE.mockResolvedValue({ data: undefined, response: { status: 204 } });
    render_(<CommentsBody reel={reel("r1")} />);
    await userEvent.click(await screen.findByRole("button", { name: "Delete your comment" }));
    await userEvent.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(await screen.findByText("[deleted]")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "View 2 replies" })).toBeInTheDocument();
  });
});

describe("blocked members", () => {
  it("removes their comments and replies the moment they are blocked", async () => {
    top = [comment("c1", { author: author("zed"), body: "from zed", replyCount: 1 }), comment("c2", { body: "from ada", replyCount: 1 })];
    replies.c2 = [comment("c3", { parentId: "c2", author: author("zed"), body: "zed reply" }), comment("c4", { parentId: "c2", body: "ada reply" })];
    render_(<CommentsBody reel={reel("r1")} />);
    await screen.findByText("from ada");
    await userEvent.click(screen.getAllByRole("button", { name: "View 1 reply" })[1]);
    await screen.findByText("zed reply");
    expect(screen.getByText("from zed")).toBeInTheDocument();

    act(() => hideCreator({ id: "a-zed", handle: "zed" }));
    expect(screen.queryByText("from zed")).not.toBeInTheDocument();
    expect(screen.queryByText("zed reply")).not.toBeInTheDocument();
    expect(screen.getByText("from ada")).toBeInTheDocument();
    expect(screen.getByText("ada reply")).toBeInTheDocument();
  });
});
