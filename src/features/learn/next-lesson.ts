import type { LessonRef, LessonType } from "./types";

type Lesson = { id: string; title: string; type: LessonType; completed: boolean };
type Curriculum = { sections: ReadonlyArray<{ id: string; title: string; lessons: ReadonlyArray<Lesson> }> };

const refOf = (l: Lesson): LessonRef => ({ id: l.id, title: l.title, type: l.type });
const flat = (c: Curriculum): Lesson[] => c.sections.flatMap((s) => s.lessons);

/** Where to resume: the first lesson not yet completed, in curriculum order. A finished course starts again at its first lesson; a course without lessons gives null. */
export function firstIncomplete(curriculum: Curriculum): LessonRef | null {
  const lessons = flat(curriculum);
  const open = lessons.find((l) => !l.completed) ?? lessons[0];
  return open ? refOf(open) : null;
}

/** The lesson after `currentId`, crossing sections; null after the last one or for an unknown id. */
export function nextLesson(curriculum: Curriculum, currentId: string): LessonRef | null {
  const lessons = flat(curriculum);
  const i = lessons.findIndex((l) => l.id === currentId);
  return i >= 0 && lessons[i + 1] ? refOf(lessons[i + 1]) : null;
}

/** The lesson before `currentId`; null before the first one or for an unknown id. */
export function previousLesson(curriculum: Curriculum, currentId: string): LessonRef | null {
  const lessons = flat(curriculum);
  const i = lessons.findIndex((l) => l.id === currentId);
  return i > 0 ? refOf(lessons[i - 1]) : null;
}
