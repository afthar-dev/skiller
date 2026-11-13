import { beforeEach, describe, expect, it, vi } from "vitest";
import { reel } from "./test-support";

const publicFetch = vi.fn();
vi.mock("@/lib/api/server", () => ({ publicFetch: (...a: unknown[]) => publicFetch(...a) }));

import { ApiError } from "@/lib/api";
import { getHashtag, getReel, normaliseTag } from "./server";

beforeEach(() => publicFetch.mockReset());
const apiError = (status: number) => new ApiError({ status, code: "X", message: "m" });

describe("getReel", () => {
  it("reads the public reel, tagged so it can be expired", async () => {
    publicFetch.mockResolvedValue(reel("r-1"));
    expect((await getReel("r-1"))?.id).toBe("r-1");
    expect(publicFetch).toHaveBeenCalledWith("/v1/reels/r-1", { tags: ["reel:r-1"] });
  });

  it("is null for a missing reel, an invalid id and a reel that is not published", async () => {
    publicFetch.mockResolvedValueOnce(null);
    expect(await getReel("gone-1")).toBeNull();
    publicFetch.mockRejectedValueOnce(apiError(400));
    expect(await getReel("not-an-id")).toBeNull();
    publicFetch.mockResolvedValueOnce(reel("h-1", { status: "HIDDEN" }));
    expect(await getReel("h-1")).toBeNull();
  });

  it("rethrows a server failure so the page shows an error, not a 404", async () => {
    publicFetch.mockRejectedValueOnce(apiError(503));
    await expect(getReel("r-5xx")).rejects.toMatchObject({ status: 503 });
  });
});

describe("getHashtag", () => {
  it("reads the first page in the chosen order", async () => {
    publicFetch.mockResolvedValue({ tag: "react", reelCount: 2, items: [reel("a")], nextCursor: null });
    expect((await getHashtag("react", "recent"))?.reelCount).toBe(2);
    expect(publicFetch).toHaveBeenCalledWith("/v1/hashtags/react/reels?sort=recent&limit=20", { tags: ["hashtag:react"] });
  });

  it("is null for an invalid tag and for a tag no reel carries", async () => {
    publicFetch.mockRejectedValueOnce(apiError(400));
    expect(await getHashtag("bad tag", "top")).toBeNull();
    publicFetch.mockResolvedValueOnce({ tag: "unused", reelCount: 0, items: [], nextCursor: null });
    expect(await getHashtag("unused", "top")).toBeNull();
  });
});

describe("normaliseTag", () => {
  it("drops the # in any spelling and lower-cases", () => {
    expect(normaliseTag("React")).toBe("react");
    expect(normaliseTag("%23React")).toBe("react");
    expect(normaliseTag("#React")).toBe("react");
    expect(normaliseTag("%E0%A4%B9")).toBe("ह");
    expect(normaliseTag("%23")).toBeNull();
  });
});
