import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => "/learning",
  useSearchParams: () => new URLSearchParams("tab=a"),
}));

const refresh = vi.fn();
const get = vi.fn();
const post = vi.fn();
let lostCb: (() => void) | null = null;
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) },
    refreshSession: () => refresh(),
    setAccessToken: vi.fn(),
    onSessionLost: (cb: () => void) => {
      lostCb = cb;
      return () => {
        lostCb = null;
      };
    },
  };
});

import { AuthProvider } from "./auth-provider";
import { useSession } from "./use-session";

const me = {
  user: { id: "u1" },
  profile: { userId: "u1", handle: "ada", displayName: "Ada", isCreator: false, updatedAt: "x" },
  roles: [],
  permissions: ["admin.users.read"],
};

function Probe() {
  const s = useSession();
  return (
    <div>
      <span data-testid="status">{s.status}</span>
      <span data-testid="name">{s.me?.profile.displayName ?? "-"}</span>
      <span data-testid="can">
        {String(s.can("admin.users.read"))}/{String(s.can("nope"))}
      </span>
      <button onClick={() => void s.signOut()}>out</button>
    </div>
  );
}

const mount = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <AuthProvider>
        <Probe />
      </AuthProvider>
    </QueryClientProvider>,
  );

const status = () => screen.getByTestId("status");

beforeEach(() => {
  replace.mockReset();
  refresh.mockReset();
  get.mockReset();
  post.mockReset();
  lostCb = null;
});

describe("AuthProvider", () => {
  it("refreshes then loads /v1/me", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    mount();
    expect(status()).toHaveTextContent("loading");
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    expect(refresh).toHaveBeenCalledBefore(get);
    expect(get).toHaveBeenCalledWith("/v1/me");
    expect(screen.getByTestId("name")).toHaveTextContent("Ada");
    expect(screen.getByTestId("can")).toHaveTextContent("true/false");
  });

  it("is signedOut, without a redirect, when there is no session on first load", async () => {
    refresh.mockResolvedValue(null);
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedOut"));
    expect(get).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });

  it("a signed-out broadcast signs this tab out and redirects once", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    const other = new BroadcastChannel("skiller-auth");
    act(() => other.postMessage("signed-out"));
    await waitFor(() => expect(status()).toHaveTextContent("signedOut"));
    expect(replace).toHaveBeenCalledTimes(1);
    other.close();
  });

  it("a lost session redirects once with the signed-out message", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    act(() => {
      lostCb?.();
      lostCb?.();
    });
    await waitFor(() => expect(status()).toHaveTextContent("signedOut"));
    expect(replace).toHaveBeenCalledTimes(1);
    const url = String(replace.mock.calls[0][0]);
    expect(url).toMatch(/^\/sign-in\?/);
    expect(url).toContain("reason=signed-out");
    expect(url).toContain("next=%2Flearning");
  });

  it("signOut calls logout, clears the session and tells other tabs", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    post.mockResolvedValue({ response: { status: 204 } });
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    const other = new BroadcastChannel("skiller-auth");
    const seen = vi.fn();
    other.onmessage = (e) => seen(e.data);
    act(() => screen.getByText("out").click());
    await waitFor(() => expect(status()).toHaveTextContent("signedOut"));
    expect(post).toHaveBeenCalledWith("/v1/auth/logout");
    await waitFor(() => expect(seen).toHaveBeenCalledWith("signed-out"));
    other.close();
  });

  it("signing out after the server ended this session still goes home, not to the lost-session page", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    // The member just revoked this very device: the logout call is refused and the failed refresh reports the session lost.
    post.mockImplementation(async () => {
      lostCb?.();
      return { error: { error: { code: "UNAUTHENTICATED", message: "x" } }, response: { status: 401 } };
    });
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    act(() => screen.getByText("out").click());
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(replace).toHaveBeenCalledTimes(1);
  });
});
