import { beforeEach, describe, expect, it, vi } from "vitest";

const publicFetch = vi.fn();
vi.mock("@/lib/api", () => ({ publicFetch: (...a: unknown[]) => publicFetch(...a) }));

import { getPublicProfile } from "./server";
import { profileTag } from "./profile-tag";

beforeEach(() => publicFetch.mockReset());

describe("getPublicProfile", () => {
  it("tags what it reads with the member's profile tag, so saving an edit can expire exactly that copy", async () => {
    publicFetch.mockResolvedValue({ handle: "Ada_1" });
    await getPublicProfile("Ada_1");
    expect(publicFetch).toHaveBeenCalledWith("/v1/profiles/Ada_1", { next: { tags: ["profile:ada_1"] } });
    expect(profileTag("ADA_1")).toBe("profile:ada_1");
  });
});
