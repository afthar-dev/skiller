import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const patch = vi.fn();
const put = vi.fn();
vi.mock("@/lib/api", async () => {
  const actual = await vi.importActual<typeof import("@/lib/api")>("@/lib/api");
  return { ...actual, api: { PATCH: (...a: unknown[]) => patch(...a), PUT: (...a: unknown[]) => put(...a), GET: vi.fn() } };
});
const reload = vi.fn(async () => undefined);
vi.mock("@/features/auth", () => ({ useSession: () => ({ status: "signedIn", me: { profile: { handle: "Ada_1" } }, reload }) }));
const refresh = vi.fn<(handle: string) => Promise<void>>(async () => undefined);
vi.mock("./refresh-profile", () => ({ refreshPublicProfile: (handle: string) => refresh(handle) }));

import { useReplaceSection, useUpdateProfile } from "./queries";

const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>;

beforeEach(() => {
  patch.mockReset();
  put.mockReset();
  refresh.mockReset();
  refresh.mockResolvedValue(undefined);
});

describe("saving profile edits", () => {
  it("expires the server's cached public profile after a basics save", async () => {
    patch.mockResolvedValue({ data: { handle: "Ada_1" }, response: { status: 200 } });
    const { result } = renderHook(() => useUpdateProfile(), { wrapper });
    result.current.mutate({ headline: "x" });
    await waitFor(() => expect(refresh).toHaveBeenCalledWith("Ada_1"));
  });

  it("expires it after a list save too", async () => {
    put.mockResolvedValue({ data: undefined, response: { status: 204 } });
    const { result } = renderHook(() => useReplaceSection("skills"), { wrapper });
    result.current.mutate({ items: [] } as never);
    await waitFor(() => expect(refresh).toHaveBeenCalledWith("Ada_1"));
  });

  it("a failure to expire the cache does not fail the save", async () => {
    patch.mockResolvedValue({ data: { handle: "Ada_1" }, response: { status: 200 } });
    refresh.mockRejectedValue(new Error("offline"));
    const { result } = renderHook(() => useUpdateProfile(), { wrapper });
    result.current.mutate({ headline: "x" });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});
