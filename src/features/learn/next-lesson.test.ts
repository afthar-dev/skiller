import { describe, expect, it } from "vitest";
import { firstIncomplete, nextLesson, previousLesson } from "./next-lesson";

const lesson = (id: string, completed = false) => ({ id, title: `Lesson ${id}`, type: "ARTICLE" as const, completed });
const curriculum = {
  sections: [
    { id: "s1", title: "One", lessons: [lesson("a", true), lesson("b", true)] },
    { id: "s2", title: "Two", lessons: [lesson("c"), lesson("d")] },
    { id: "s3", title: "Three", lessons: [lesson("e")] },
  ],
};

describe("firstIncomplete", () => {
  it("skips completed lessons, across sections", () => {
    expect(firstIncomplete(curriculum)?.id).toBe("c");
  });

  it("returns a lesson that is not the first one when only a later one is open", () => {
    const c = { sections: [{ id: "s", title: "S", lessons: [lesson("a", true), lesson("b", true), lesson("c", false)] }] };
    expect(firstIncomplete(c)?.id).toBe("c");
  });

  it("starts again from the first lesson when everything is complete", () => {
    const done = { sections: [{ id: "s", title: "S", lessons: [lesson("a", true), lesson("b", true)] }] };
    expect(firstIncomplete(done)?.id).toBe("a");
  });

  it("is null for a course without lessons", () => {
    expect(firstIncomplete({ sections: [{ id: "s", title: "S", lessons: [] }] })).toBeNull();
    expect(firstIncomplete({ sections: [] })).toBeNull();
  });
});

describe("nextLesson", () => {
  it("steps within a section and crosses to the next section", () => {
    expect(nextLesson(curriculum, "c")?.id).toBe("d");
    expect(nextLesson(curriculum, "d")?.id).toBe("e");
    expect(nextLesson(curriculum, "b")?.id).toBe("c");
  });

  it("skips empty sections", () => {
    const c = { sections: [{ id: "s1", title: "A", lessons: [lesson("a")] }, { id: "s2", title: "B", lessons: [] }, { id: "s3", title: "C", lessons: [lesson("z")] }] };
    expect(nextLesson(c, "a")?.id).toBe("z");
  });

  it("is null after the last lesson and for an unknown lesson", () => {
    expect(nextLesson(curriculum, "e")).toBeNull();
    expect(nextLesson(curriculum, "nope")).toBeNull();
  });
});

describe("previousLesson", () => {
  it("mirrors nextLesson", () => {
    expect(previousLesson(curriculum, "c")?.id).toBe("b");
    expect(previousLesson(curriculum, "a")).toBeNull();
  });
});
