import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const updateTag = vi.fn();
vi.mock("next/cache", () => ({ updateTag: (...a: unknown[]) => updateTag(...a) }));

import { refreshCoursePage } from "./refresh-course";

const fetchMock = vi.fn();
beforeEach(() => {
  updateTag.mockReset();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("refreshCoursePage", () => {
  it("expires the tag the course page reads with, for a member who has a review on the course", async () => {
    fetchMock.mockResolvedValue(new Response("{}", { status: 200 }));
    await refreshCoursePage("intro-design", "tok");
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/v1\/courses\/intro-design\/reviews\/mine$/);
    expect(fetchMock.mock.calls[0][1].headers.authorization).toBe("Bearer tok");
    expect(updateTag).toHaveBeenCalledWith("course:intro-design");
  });
  it("does nothing without a session: no token, or one the API refuses", async () => {
    await refreshCoursePage("intro-design", null);
    expect(fetchMock).not.toHaveBeenCalled();
    fetchMock.mockResolvedValue(new Response("{}", { status: 401 }));
    await refreshCoursePage("intro-design", "stale");
    fetchMock.mockResolvedValue(new Response("{}", { status: 404 }));
    await refreshCoursePage("intro-design", "tok");
    expect(updateTag).not.toHaveBeenCalled();
  });
  it("ignores an empty or oversized slug", async () => {
    await refreshCoursePage("", "tok");
    await refreshCoursePage("x".repeat(201), "tok");
    expect(updateTag).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
