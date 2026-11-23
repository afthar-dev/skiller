import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
let path = "/learning";
const toastError = vi.fn();
vi.mock("sonner", () => ({ toast: { error: (...a: unknown[]) => toastError(...a) } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => path,
  useSearchParams: () => new URLSearchParams("tab=a"),
}));

const refresh = vi.fn();
const get = vi.fn();
const post = vi.fn();
let lostCb: (() => void) | null = null;
let identityCb: (() => void) | null = null;
const reload = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return {
    ...actual,
    api: { GET: (...a: unknown[]) => get(...a), POST: (...a: unknown[]) => post(...a) },
    refreshSession: () => refresh(),
    setAccessToken: vi.fn(),
    onIdentityChanged: (cb: () => void) => {
      identityCb = cb;
      return () => {
        identityCb = null;
      };
    },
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
      <span data-testid="flags">
        {String(s.sessionLost)}/{String(s.signingOut)}
      </span>
      <span data-testid="name">{s.me?.profile.displayName ?? "-"}</span>
      <span data-testid="can">
        {String(s.can("admin.users.read"))}/{String(s.can("nope"))}
      </span>
      <button onClick={() => void s.signOut()}>out</button>
      <button onClick={() => void s.reload()}>reload</button>
    </div>
  );
}

const tree = (client: QueryClient) => (
  <QueryClientProvider client={client}>
    <AuthProvider>
      <Probe />
    </AuthProvider>
  </QueryClientProvider>
);
const mount = () => {
  const client = new QueryClient();
  const view = render(tree(client));
  return {
    goTo: (to: string) => {
      path = to;
      view.rerender(tree(client));
    },
  };
};

// The default waitFor budget (1 s) is a timing guess that a loaded machine misses; the assertions are the same, only the allowance is generous.
const SETTLE = { timeout: 10_000 };
const status = () => screen.getByTestId("status");

/**
 * A same-process BroadcastChannel that delivers synchronously to the other open channels of the same name. The real one crosses threads: a
 * message can arrive late under load, or reach a provider of a later test, which made the tests that use it flaky. Closing removes a channel.
 */
const channels = new Map<string, Set<StubChannel>>();
class StubChannel {
  onmessage: ((event: { data: unknown }) => void) | null = null;
  constructor(readonly name: string) {
    channels.set(name, (channels.get(name) ?? new Set()).add(this));
  }
  postMessage(data: unknown) {
    for (const other of channels.get(this.name) ?? []) if (other !== this) other.onmessage?.({ data });
  }
  close() {
    channels.get(this.name)?.delete(this);
  }
}

beforeEach(() => {
  channels.clear();
  vi.stubGlobal("BroadcastChannel", StubChannel);
  replace.mockReset();
  refresh.mockReset();
  get.mockReset();
  post.mockReset();
  toastError.mockReset();
  path = "/learning";
  lostCb = null;
  identityCb = null;
  reload.mockReset();
  vi.stubGlobal("location", { ...window.location, reload, search: "" });
});

afterEach(() => vi.unstubAllGlobals());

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

  it("another tab signing in as a different user ends this tab's session and reloads; the same user changes nothing", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    const other = new BroadcastChannel("skiller-auth");
    act(() => other.postMessage("signed-in:u1"));
    expect(reload).not.toHaveBeenCalled();
    expect(status()).toHaveTextContent("signedIn");
    act(() => other.postMessage("signed-in:u2"));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(status()).toHaveTextContent("signedOut");
    other.close();
  });

  it("a refresh that hands back another user (the cookie was switched in another tab) clears this tab and reloads", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    expect(identityCb).not.toBeNull();
    act(() => identityCb?.());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(status()).toHaveTextContent("signedOut");
    expect(replace).not.toHaveBeenCalled();
  });

  it("signing in here tells the other tabs who signed in", async () => {
    refresh.mockResolvedValue(null);
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    const seen = vi.fn();
    const other = new BroadcastChannel("skiller-auth");
    other.onmessage = (e) => seen(e.data);
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedOut"));
    expect(seen).not.toHaveBeenCalled();
    act(() => screen.getByText("reload").click());
    await waitFor(() => expect(seen).toHaveBeenCalledWith("signed-in:u1"));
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

  it("a failed logout is tried once more, then the member stays signed in and is told", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    // SessionService answers 503 "please retry" when it cannot mark the session revoked.
    post.mockResolvedValue({ error: { error: { code: "SERVICE_UNAVAILABLE", message: "x" } }, response: { status: 503 } });
    const channelMessage = vi.fn();
    const other = new BroadcastChannel("skiller-auth");
    other.onmessage = (e) => channelMessage(e.data);
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    act(() => screen.getByText("out").click());
    await waitFor(() => expect(toastError).toHaveBeenCalledWith(expect.stringMatching(/could not sign you out/i)));
    expect(post).toHaveBeenCalledTimes(2);
    expect(status()).toHaveTextContent("signedIn");
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByTestId("flags")).toHaveTextContent("false/false");
    expect(channelMessage).not.toHaveBeenCalled();
    other.close();
  });

  it("a logout that fails once (network) and then works signs the member out", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    post.mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue({ response: { status: 204 } });
    mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    act(() => screen.getByText("out").click());
    await waitFor(() => expect(status()).toHaveTextContent("signedOut"));
    expect(post).toHaveBeenCalledTimes(2);
    expect(replace).toHaveBeenCalledWith("/");
    expect(toastError).not.toHaveBeenCalled();
  });

  it("the lost-session flag ends once the app has left the page, so Back is gated normally", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    const { goTo } = mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"), SETTLE);
    expect(lostCb).not.toBeNull(); // the loss listener is registered, so firing it cannot be a silent no-op
    act(() => lostCb?.());
    await waitFor(() => expect(screen.getByTestId("flags")).toHaveTextContent("true/false"), SETTLE);
    goTo("/sign-in");
    await waitFor(() => expect(screen.getByTestId("flags")).toHaveTextContent("false/false"), SETTLE);
    goTo("/learning"); // Back to the page the session was lost on
    expect(screen.getByTestId("flags")).toHaveTextContent("false/false");
  }, 30_000);

  it("the signing-out flag also ends after leaving the page", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    post.mockResolvedValue({ response: { status: 204 } });
    const { goTo } = mount();
    await waitFor(() => expect(status()).toHaveTextContent("signedIn"));
    act(() => screen.getByText("out").click());
    await waitFor(() => expect(screen.getByTestId("flags")).toHaveTextContent("false/true"));
    goTo("/");
    await waitFor(() => expect(screen.getByTestId("flags")).toHaveTextContent("false/false"));
    goTo("/learning");
    expect(screen.getByTestId("flags")).toHaveTextContent("false/false");
  });
});
