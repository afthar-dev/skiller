import type { OrderBody, Section } from "./types";

/** What the author arranged and has not saved yet: section ids in order and, per section, lesson ids in order. */
export type OrderDraft = { sectionIds: string[]; lessonIds: Record<string, string[]> };

export function toDraft(sections: Section[]): OrderDraft {
  return { sectionIds: sections.map((s) => s.id), lessonIds: Object.fromEntries(sections.map((s) => [s.id, s.lessons.map((l) => l.id)])) };
}

/**
 * The curriculum as it should be shown: the server's content in the author's unsaved order. Anything the draft does not know yet (a section
 * or lesson added since) goes to the end of its place; anything that no longer exists is dropped.
 */
export function applyDraft(sections: Section[], draft: OrderDraft | null): Section[] {
  if (!draft) return sections;
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const lessonById = new Map(sections.flatMap((s) => s.lessons.map((l) => [l.id, l] as const)));
  const ids = [...draft.sectionIds.filter((id) => sectionById.has(id)), ...sections.map((s) => s.id).filter((id) => !draft.sectionIds.includes(id))];
  const placed = new Set<string>();
  const result = ids.map((id) => {
    const lessons = (draft.lessonIds[id] ?? []).flatMap((lessonId) => {
      const lesson = lessonById.get(lessonId);
      if (!lesson || placed.has(lessonId)) return [];
      placed.add(lessonId);
      return [lesson];
    });
    return { ...sectionById.get(id)!, lessons };
  });
  // Lessons the draft never placed (added after it was made) stay in the section the server put them in.
  for (const s of sections) {
    for (const lesson of s.lessons) {
      if (!placed.has(lesson.id)) {
        result.find((r) => r.id === s.id)!.lessons.push(lesson);
        placed.add(lesson.id);
      }
    }
  }
  return result;
}

const move = <T,>(list: T[], from: number, to: number): T[] => {
  if (from < 0 || to < 0 || from >= list.length || to >= list.length || from === to) return list;
  const next = list.slice();
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
};

/** Moves a section up (-1) or down (+1). */
export function moveSectionBy(sections: Section[], sectionId: string, delta: -1 | 1): Section[] {
  const from = sections.findIndex((s) => s.id === sectionId);
  return move(sections, from, from + delta);
}

/** Puts section `activeId` where section `overId` is (drag and drop). */
export function moveSectionTo(sections: Section[], activeId: string, overId: string): Section[] {
  return move(sections, sections.findIndex((s) => s.id === activeId), sections.findIndex((s) => s.id === overId));
}

/**
 * Moves a lesson up (-1) or down (+1). At the top of a section it goes to the end of the section above, at the bottom to the start of the
 * section below, so the keyboard can place a lesson anywhere.
 */
export function moveLessonBy(sections: Section[], lessonId: string, delta: -1 | 1): Section[] {
  const si = sections.findIndex((s) => s.lessons.some((l) => l.id === lessonId));
  if (si < 0) return sections;
  const li = sections[si].lessons.findIndex((l) => l.id === lessonId);
  const lesson = sections[si].lessons[li];
  const target = li + delta;
  if (target >= 0 && target < sections[si].lessons.length) {
    return sections.map((s, i) => (i === si ? { ...s, lessons: move(s.lessons, li, target) } : s));
  }
  const neighbour = si + delta;
  if (neighbour < 0 || neighbour >= sections.length) return sections;
  return sections.map((s, i) => {
    if (i === si) return { ...s, lessons: s.lessons.filter((l) => l.id !== lessonId) };
    if (i === neighbour) return { ...s, lessons: delta < 0 ? [...s.lessons, lesson] : [lesson, ...s.lessons] };
    return s;
  });
}

/** Puts lesson `activeId` where lesson `overId` is, inside one section (drag and drop). */
export function moveLessonTo(sections: Section[], sectionId: string, activeId: string, overId: string): Section[] {
  return sections.map((s) => (s.id === sectionId ? { ...s, lessons: move(s.lessons, s.lessons.findIndex((l) => l.id === activeId), s.lessons.findIndex((l) => l.id === overId)) } : s));
}

const signature = (sections: Section[]) => JSON.stringify(sections.map((s) => [s.id, s.lessons.map((l) => l.id)]));

/** Whether the arrangement differs from what the server has. */
export function orderChanged(server: Section[], shown: Section[]): boolean {
  return signature(server) !== signature(shown);
}

/** The body of `PUT /order`: every section and every lesson exactly once. */
/** `expectedVersion` is the curriculum version the arrangement was made from: the API refuses the save if the curriculum changed since. */
export function orderBody(sections: Section[], expectedVersion: string): OrderBody {
  return { expectedVersion, sections: sections.map((s) => ({ id: s.id, lessonIds: s.lessons.map((l) => l.id) })) };
}
