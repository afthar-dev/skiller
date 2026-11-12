import { describe, expect, it } from "vitest";
import { applyDraft, moveLessonBy, moveLessonTo, moveSectionBy, moveSectionTo, orderBody, orderChanged, toDraft } from "./order";
import type { Lesson, Section } from "./types";

const lesson = (id: string, sectionId: string): Lesson => ({ id, sectionId, title: id, type: "ARTICLE", position: 0, isFreePreview: false, isRequired: true, videoAssetId: null, durationSec: null, articleBody: null, resourceAssetId: null, quizId: null });
const section = (id: string, lessons: string[]): Section => ({ id, title: id, position: 0, lessons: lessons.map((l) => lesson(l, id)) });
const ids = (sections: Section[]) => sections.map((s) => `${s.id}:${s.lessons.map((l) => l.id).join(",")}`);

const base = () => [section("s1", ["a", "b"]), section("s2", ["c"]), section("s3", [])];

describe("moving", () => {
  it("moves sections up and down and stops at the ends", () => {
    expect(ids(moveSectionBy(base(), "s2", -1))).toEqual(["s2:c", "s1:a,b", "s3:"]);
    expect(ids(moveSectionBy(base(), "s1", -1))).toEqual(ids(base()));
    expect(ids(moveSectionBy(base(), "s3", 1))).toEqual(ids(base()));
  });
  it("moves a section to where another is", () => {
    expect(ids(moveSectionTo(base(), "s1", "s3"))).toEqual(["s2:c", "s3:", "s1:a,b"]);
  });
  it("moves lessons inside a section and across its edges", () => {
    expect(ids(moveLessonBy(base(), "a", 1))).toEqual(["s1:b,a", "s2:c", "s3:"]);
    expect(ids(moveLessonBy(base(), "b", 1))).toEqual(["s1:a", "s2:b,c", "s3:"]);
    expect(ids(moveLessonBy(base(), "c", -1))).toEqual(["s1:a,b,c", "s2:", "s3:"]);
    expect(ids(moveLessonBy(base(), "a", -1))).toEqual(ids(base()));
  });
  it("moves a lesson to where another is within its section", () => {
    expect(ids(moveLessonTo(base(), "s1", "a", "b"))).toEqual(["s1:b,a", "s2:c", "s3:"]);
  });
});

describe("the order body", () => {
  it("lists every section and lesson exactly once", () => {
    const moved = moveLessonBy(base(), "b", 1);
    const body = orderBody(moved, "v1");
    expect(body.expectedVersion).toBe("v1");
    expect(body.sections.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    const all = body.sections.flatMap((s) => s.lessonIds);
    expect(all.sort()).toEqual(["a", "b", "c"]);
    expect(new Set(all).size).toBe(all.length);
  });
  it("knows when nothing changed", () => {
    expect(orderChanged(base(), base())).toBe(false);
    expect(orderChanged(base(), moveSectionBy(base(), "s2", -1))).toBe(true);
  });
});

describe("applyDraft", () => {
  it("shows the saved order when there is no draft", () => {
    const s = base();
    expect(applyDraft(s, null)).toBe(s);
  });
  it("keeps the author's order when the server data is refreshed", () => {
    const draft = toDraft(moveSectionBy(base(), "s2", -1));
    expect(ids(applyDraft(base(), draft))).toEqual(["s2:c", "s1:a,b", "s3:"]);
  });
  it("puts new sections and lessons at the end and drops deleted ones", () => {
    const draft = toDraft(moveLessonBy(base(), "a", 1));
    const refreshed = [section("s1", ["a", "b", "n"]), section("s2", []), section("s4", ["d"])];
    expect(ids(applyDraft(refreshed, draft))).toEqual(["s1:b,a,n", "s2:", "s4:d"]);
  });
});
