import { beforeEach, describe, expect, it, vi } from "vitest";

const updateTag = vi.fn();
vi.mock("next/cache", () => ({ updateTag: (...a: unknown[]) => updateTag(...a) }));

import { refreshCoursePage } from "./refresh-course";

beforeEach(() => updateTag.mockReset());

describe("refreshCoursePage", () => {
  it("expires the tag the course page reads with", async () => {
    await refreshCoursePage("intro-design");
    expect(updateTag).toHaveBeenCalledWith("course:intro-design");
  });
  it("ignores an empty or oversized slug", async () => {
    await refreshCoursePage("");
    await refreshCoursePage("x".repeat(201));
    expect(updateTag).not.toHaveBeenCalled();
  });
});
