import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updateTag = vi.fn();
vi.mock("next/cache", () => ({ updateTag: (...a: unknown[]) => updateTag(...a) }));

import { refreshPublicProfile } from "./refresh-profile";

const fetchMock = vi.fn();
const me = (handle: string) => new Response(JSON.stringify({ profile: { handle } }), { status: 200 });
beforeEach(() => {
  updateTag.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("refreshPublicProfile", () => {
  it("expires the profile tag for the signed-in member's own handle", async () => {
    fetchMock.mockResolvedValue(me("ada"));
    await refreshPublicProfile("ada", "tok");
    expect(updateTag).toHaveBeenCalledTimes(1);
  });
  it("does nothing for another member's handle, without a session, or with a refused token", async () => {
    fetchMock.mockResolvedValue(me("ada"));
    await refreshPublicProfile("grace", "tok");
    await refreshPublicProfile("ada", null);
    fetchMock.mockResolvedValue(new Response("{}", { status: 401 }));
    await refreshPublicProfile("ada", "stale");
    expect(updateTag).not.toHaveBeenCalled();
  });
});
