import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";

vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn(), push: vi.fn() }), usePathname: () => "/reels", useSearchParams: () => new URLSearchParams() }));

const get = vi.fn();
const post = vi.fn();
const put = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a), PUT: (...a: unknown[]) => put(...a) },
    refreshSession: () => Promise.resolve("tok"),
    setAccessToken: vi.fn(),
    onSessionLost: () => () => undefined,
  };
});

import { AuthProvider, useSession } from "@/features/auth";
import { isCreatorHidden, isReelUnavailable, useAvailability, hideCreator, markReelUnavailable } from "./availability";
import "./session-reset";
import { toggleEngagement, useEngagement } from "./engagement";

const me = { user: { id: "u1" }, profile: { userId: "u1", handle: "ada", displayName: "Ada", isCreator: false, updatedAt: "x" }, roles: [], permissions: [] };

function Out() {
  const s = useSession();
  return (
    <>
      <span data-testid="status">{s.status}</span>
      <button onClick={() => void s.signOut()}>out</button>
    </>
  );
}

beforeEach(() => {
  get.mockResolvedValue({ data: me, response: { status: 200 } });
  post.mockResolvedValue({ response: { status: 204 } });
  put.mockResolvedValue({ data: { liked: true, likeCount: 6 }, response: { status: 200 } });
});

describe("reel state when the session ends", () => {
  it("a second member in the same tab sees none of the first member's likes, blocks or hidden reels", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <Out />
        </AuthProvider>
      </QueryClientProvider>,
    );
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedIn"));

    const r = reel("r1");
    const engagement = renderHook(() => useEngagement(r));
    const availability = renderHook(() => useAvailability());
    await act(async () => {
      await toggleEngagement(r, "like");
      hideCreator(r.creator);
      markReelUnavailable("r1");
    });
    expect(engagement.result.current.liked).toBe(true);
    expect(isCreatorHidden(availability.result.current, r.creator)).toBe(true);

    act(() => screen.getByText("out").click());
    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("signedOut"));

    // The next person's copy of the same reel says "not liked": it must show so.
    const next = renderHook(() => useEngagement(reel("r1")));
    expect(next.result.current).toMatchObject({ liked: false, likeCount: 5 });
    expect(isCreatorHidden(availability.result.current, r.creator)).toBe(false);
    expect(isReelUnavailable(availability.result.current, r)).toBe(false);
  });
});
