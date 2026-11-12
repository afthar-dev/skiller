import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push, replace: vi.fn() }), usePathname: () => "/u/ada" }));

let session: { status: string; me: unknown; error?: unknown; retry?: () => Promise<void> };
vi.mock("@/features/auth", () => ({ useSession: () => session }));

const get = vi.fn();
const post = vi.fn();
const del = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a), DELETE: (...a: unknown[]) => del(...a) },
  };
});

import { FollowButton } from "./follow-button";

const signedIn = { status: "signedIn", me: { profile: { handle: "me" } } };
const view = (isFollowing: boolean) => ({ data: { handle: "ada", isFollowing }, response: { status: 200 } });
const fail = { error: { error: { code: "INTERNAL", message: "x" }, requestId: "r1" }, response: { status: 500 } };

function renderButton() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <FollowButton handle="ada" />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  push.mockReset();
  get.mockReset();
  post.mockReset();
  del.mockReset();
  session = signedIn;
});

describe("FollowButton", () => {
  it("follows optimistically and keeps the state on success", async () => {
    get.mockResolvedValue(view(false));
    let release!: () => void;
    post.mockReturnValue(new Promise((r) => (release = () => r({ data: undefined, response: { status: 204 } }))));
    renderButton();
    const button = await screen.findByRole("button", { name: "Follow" });
    await waitFor(() => expect(button).toBeEnabled());
    await userEvent.click(button);
    expect(await screen.findByRole("button", { name: "Following" })).toHaveAttribute("aria-pressed", "true");
    release();
    await waitFor(() => expect(post).toHaveBeenCalledWith("/v1/profiles/{handle}/follow", { params: { path: { handle: "ada" } } }));
    expect(screen.getByRole("button", { name: "Following" })).toBeInTheDocument();
  });

  it("unfollows with DELETE", async () => {
    // The settled request refetches, so the second read already shows the unfollow.
    get.mockResolvedValueOnce(view(true)).mockResolvedValue(view(false));
    del.mockResolvedValue({ data: undefined, response: { status: 204 } });
    renderButton();
    const following = await screen.findByRole("button", { name: "Following" });
    await waitFor(() => expect(following).toBeEnabled());
    await userEvent.click(following);
    expect(await screen.findByRole("button", { name: "Follow" })).toBeInTheDocument();
    expect(del).toHaveBeenCalledWith("/v1/profiles/{handle}/follow", { params: { path: { handle: "ada" } } });
  });

  it("rolls back and shows a message when the request fails", async () => {
    get.mockResolvedValue(view(false));
    post.mockResolvedValue(fail);
    renderButton();
    const follow = await screen.findByRole("button", { name: "Follow" });
    await waitFor(() => expect(follow).toBeEnabled());
    await userEvent.click(follow);
    expect(await screen.findByRole("alert")).toHaveTextContent(/something went wrong/i);
    expect(screen.getByRole("button", { name: "Follow" })).toHaveAttribute("aria-pressed", "false");
  });

  it("sends a signed-out visitor to sign in with next", async () => {
    session = { status: "signedOut", me: null };
    renderButton();
    await userEvent.click(screen.getByRole("button", { name: "Follow" }));
    expect(push).toHaveBeenCalledWith("/sign-in?next=%2Fu%2Fada");
    expect(post).not.toHaveBeenCalled();
    expect(get).not.toHaveBeenCalled();
  });

  it("shows the error with a retry, not a dead button, when the session restore failed", async () => {
    const retry = vi.fn().mockResolvedValue(undefined);
    session = { status: "loading", me: null, error: new TypeError("Failed to fetch"), retry };
    renderButton();
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Follow" })).not.toBeInTheDocument();
  });

  it("renders nothing on your own profile", () => {
    session = { status: "signedIn", me: { profile: { handle: "ada" } } };
    const { container } = renderButton();
    expect(container).toBeEmptyDOMElement();
  });
});
