import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";

const replace = vi.fn();
let path = "/settings";
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => path,
  useSearchParams: () => new URLSearchParams(),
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
import { RequireAuth } from "./require-auth";
import { useSession } from "./use-session";

const me = {
  user: { id: "u1" },
  profile: { userId: "u1", handle: "ada", displayName: "Ada", isCreator: false, updatedAt: "x" },
  roles: [],
  permissions: [],
};

function Out() {
  const { signOut } = useSession();
  return <button onClick={() => void signOut()}>out</button>;
}

const tree = (client: QueryClient) => (
  <QueryClientProvider client={client}>
    <AuthProvider>
      <RequireAuth>
        <p>private page</p>
        <Out />
      </RequireAuth>
    </AuthProvider>
  </QueryClientProvider>
);

function mount() {
  const client = new QueryClient();
  const view = render(tree(client));
  return {
    goTo: (to: string) => {
      path = to;
      view.rerender(tree(client));
    },
  };
}

// findByText resolves from a DOM mutation, which can fire before React has run the provider's passive effects (the ones that copy the
// status and path into refs the session-lost and sign-out handlers read). Under load that gap is wide enough to make the handler see
// "loading" and ignore the event. Flushing the pending effects here makes the order deterministic instead of timing-dependent.
async function shownAndSettled() {
  await screen.findByText("private page");
  await act(async () => {});
}

beforeEach(() => {
  replace.mockReset();
  refresh.mockReset();
  get.mockReset();
  post.mockReset();
  path = "/settings";
  lostCb = null;
});

describe("RequireAuth", () => {
  it("sends a visitor with no session to sign-in with the page to come back to", async () => {
    refresh.mockResolvedValue(null);
    mount();
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/sign-in?next=%2Fsettings"));
    expect(screen.queryByText("private page")).not.toBeInTheDocument();
  });

  it("shows the page to a signed-in member", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    mount();
    expect(await screen.findByText("private page")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("Back to a private page after losing the session goes to sign-in instead of spinning for ever", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    const { goTo } = mount();
    await shownAndSettled();
    act(() => lostCb?.());
    // The provider's own redirect, with its message, is the only one while still on the page it was lost on.
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(String(replace.mock.calls[0][0])).toContain("reason=signed-out");
    goTo("/sign-in");
    replace.mockClear();
    goTo("/home"); // Back
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/sign-in?next=%2Fhome"));
  });

  it("Back to a private page after signing out goes to sign-in instead of spinning for ever", async () => {
    refresh.mockResolvedValue("tok");
    get.mockResolvedValue({ data: me, response: { status: 200 } });
    post.mockResolvedValue({ response: { status: 204 } });
    const { goTo } = mount();
    await shownAndSettled();
    act(() => screen.getByText("out").click());
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    replace.mockClear();
    goTo("/");
    goTo("/settings"); // Back
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/sign-in?next=%2Fsettings"));
  });
});
