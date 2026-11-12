"use client";

import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import { useMemo, useState, type FormEvent } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ConfirmButton, IDLE, SaveBadge, Select, type SaveState } from "./controls";
import { isLocked, studioErrorText } from "./helpers";
import { LessonEditor } from "./lesson-editor";
import { applyDraft, moveLessonBy, moveLessonTo, moveSectionBy, moveSectionTo, orderBody, orderChanged, toDraft, type OrderDraft } from "./order";
import {
  useAddLesson,
  useAddSection,
  useCurriculum,
  useDeleteLesson,
  useDeleteSection,
  useRenameSection,
  useSaveOrder,
  useStudioCourse,
  useUpdateLesson,
} from "./queries";
import type { Curriculum, Lesson, LessonType, Section, StudioCourse } from "./types";

const TYPE_LABEL: Record<LessonType, string> = {
  VIDEO: "Video",
  ARTICLE: "Article",
  RESOURCE: "Resource",
  QUIZ: "Quiz",
};

export function CurriculumTab({ courseId }: { courseId: string }) {
  const course = useStudioCourse(courseId);
  const curriculum = useCurriculum(courseId);
  if (course.isPending || curriculum.isPending) return <Loading label="Loading the curriculum" />;
  if (course.isError) return <ErrorState error={course.error} onRetry={() => void course.refetch()} />;
  if (curriculum.isError) return <ErrorState error={curriculum.error} onRetry={() => void curriculum.refetch()} />;
  return <CurriculumEditor course={course.data} curriculum={curriculum.data} />;
}

function CurriculumEditor({ course, curriculum }: { course: StudioCourse; curriculum: Curriculum }) {
  const readOnly = isLocked(course);
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  /** The curriculum version the draft was started from: what the API checks the save against. */
  const [draftVersion, setDraftVersion] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const shown = useMemo(() => applyDraft(curriculum.sections, draft), [curriculum.sections, draft]);
  const dirty = orderChanged(curriculum.sections, shown);
  const saveOrder = useSaveOrder(course.id);
  const addSection = useAddSection(course.id);
  const [newTitle, setNewTitle] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const curriculumQuery = useCurriculum(course.id);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const arrange = (next: Section[]) => {
    setSaved(false);
    setNotice(null);
    setDraftVersion((v) => v ?? curriculum.version);
    setDraft(toDraft(next));
  };

  function onSectionDragEnd({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) arrange(moveSectionTo(shown, String(active.id), String(over.id)));
  }

  async function onSaveOrder() {
    setNotice(null);
    try {
      await saveOrder.mutateAsync(orderBody(shown, draftVersion ?? curriculum.version));
      setDraft(null);
      setDraftVersion(null);
      setSaved(true);
    } catch (e) {
      // Someone (another tab) changed the structure: never overwrite it silently. Show the server's version and say so.
      if (e instanceof ApiError && (e.code === "ORDER_STALE" || e.code === "ORDER_INVALID" || e.code === "COURSE_IN_REVIEW" || e.status === 409)) {
        setDraft(null);
        setDraftVersion(null);
        await curriculumQuery.refetch();
        setNotice(`${studioErrorText(e)} We reloaded the latest curriculum, so your arrangement was not saved. Check it and arrange again if you still want to.`);
      } else {
        setNotice(studioErrorText(e));
      }
    }
  }

  async function onAddSection(event: FormEvent) {
    event.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    setAddError(null);
    try {
      await addSection.mutateAsync(title);
      setNewTitle("");
    } catch (e) {
      setAddError(studioErrorText(e));
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Drag a handle, or focus it and press Space, then the arrow keys. The arrow buttons work too. Order is saved when you press Save order.
        </p>
        {!readOnly && (
          <div className="flex items-center gap-3">
            {dirty && <span className="text-sm text-muted-foreground">Unsaved order</span>}
            {saved && !dirty && (
              <span role="status" className="text-sm text-muted-foreground">
                Order saved
              </span>
            )}
            <Button type="button" disabled={!dirty || saveOrder.isPending} onClick={() => void onSaveOrder()}>
              {saveOrder.isPending ? "Saving" : "Save order"}
            </Button>
          </div>
        )}
      </div>

      {notice && (
        <p role="alert" className="rounded-md border border-error/40 p-3 text-sm text-error">
          {notice}
        </p>
      )}

      {shown.length === 0 ? (
        <Empty title="No sections yet" hint={readOnly ? undefined : "A section groups lessons. Add the first one below."} />
      ) : (
        <DndContext id="sections" sensors={sensors} collisionDetection={closestCenter} onDragEnd={onSectionDragEnd}>
          <SortableContext items={shown.map((s) => s.id)} strategy={verticalListSortingStrategy}>
            <ol className="flex flex-col gap-4">
              {shown.map((section, index) => (
                <SectionCard
                  key={section.id}
                  course={course}
                  section={section}
                  first={index === 0}
                  last={index === shown.length - 1}
                  readOnly={readOnly}
                  sensors={sensors}
                  onMoveSection={(delta) => arrange(moveSectionBy(shown, section.id, delta))}
                  onMoveLesson={(lessonId, delta) => arrange(moveLessonBy(shown, lessonId, delta))}
                  onDragLesson={(activeId, overId) => arrange(moveLessonTo(shown, section.id, activeId, overId))}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}

      {!readOnly && (
        <form onSubmit={onAddSection} className="flex flex-col gap-2 sm:flex-row sm:items-end" noValidate>
          <div className="flex flex-1 flex-col gap-1.5">
            <label htmlFor="new-section" className="text-sm font-medium">
              New section
            </label>
            <Input
              id="new-section"
              value={newTitle}
              maxLength={120}
              placeholder="Getting started"
              className="h-11 text-base md:h-9"
              onChange={(e) => setNewTitle(e.target.value)}
            />
          </div>
          <Button type="submit" className="h-11 md:h-9" disabled={!newTitle.trim() || addSection.isPending}>
            Add section
          </Button>
        </form>
      )}
      {addError && (
        <p role="alert" className="text-sm text-error">
          {addError}
        </p>
      )}
    </div>
  );
}

type SectionProps = {
  course: StudioCourse;
  section: Section;
  first: boolean;
  last: boolean;
  readOnly: boolean;
  sensors: ReturnType<typeof useSensors>;
  onMoveSection(delta: -1 | 1): void;
  onMoveLesson(lessonId: string, delta: -1 | 1): void;
  onDragLesson(activeId: string, overId: string): void;
};

function SectionCard({ course, section, first, last, readOnly, sensors, onMoveSection, onMoveLesson, onDragLesson }: SectionProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: section.id, disabled: readOnly });
  const rename = useRenameSection(course.id);
  const remove = useDeleteSection(course.id);
  const [title, setTitle] = useState(section.title);
  const [state, setState] = useState<SaveState>(IDLE);

  async function commitTitle() {
    const next = title.trim();
    if (!next) {
      setTitle(section.title);
      return;
    }
    if (next === section.title) return;
    setState({ status: "saving" });
    try {
      await rename.mutateAsync({ sectionId: section.id, title: next });
      setState({ status: "saved" });
    } catch (e) {
      setState({ status: "error", message: studioErrorText(e) });
    }
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("rounded-xl border border-border bg-card p-3 sm:p-4", isDragging && "relative z-10 opacity-80 shadow-lg")}
      aria-label={`Section ${section.title}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {!readOnly && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Reorder section ${section.title}`}
            className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60 md:size-9"
          >
            <GripVertical className="size-5" aria-hidden />
          </button>
        )}
        <Input
          aria-label="Section title"
          value={title}
          maxLength={120}
          disabled={readOnly}
          className="h-11 min-w-0 flex-1 text-base font-semibold md:h-9"
          onChange={(e) => setTitle(e.target.value)}
          onBlur={() => void commitTitle()}
        />
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <SaveBadge state={state} />
          {!readOnly && (
            <>
              <Button type="button" variant="outline" size="icon" aria-label={`Move section ${section.title} up`} disabled={first} onClick={() => onMoveSection(-1)}>
                <ArrowUp aria-hidden />
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label={`Move section ${section.title} down`} disabled={last} onClick={() => onMoveSection(1)}>
                <ArrowDown aria-hidden />
              </Button>
              <ConfirmButton
                label="Delete"
                name={`section ${section.title}`}
                question={`Delete this section and its ${section.lessons.length} lesson${section.lessons.length === 1 ? "" : "s"}?`}
                pending={remove.isPending}
                onConfirm={() => remove.mutate(section.id)}
              />
            </>
          )}
        </div>
      </div>
      {remove.isError && (
        <p role="alert" className="mt-2 text-sm text-error">
          {studioErrorText(remove.error)}
        </p>
      )}

      <div className="mt-3">
        {section.lessons.length === 0 ? (
          <p className="px-1 py-3 text-sm text-muted-foreground">No lessons in this section yet.</p>
        ) : (
          <DndContext
            id={`lessons-${section.id}`}
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={({ active, over }) => {
              if (over && active.id !== over.id) onDragLesson(String(active.id), String(over.id));
            }}
          >
            <SortableContext items={section.lessons.map((l) => l.id)} strategy={verticalListSortingStrategy}>
              <ol className="flex flex-col gap-2">
                {section.lessons.map((lesson, i) => (
                  <LessonRow
                    key={lesson.id}
                    course={course}
                    lesson={lesson}
                    readOnly={readOnly}
                    canUp={!(first && i === 0)}
                    canDown={!(last && i === section.lessons.length - 1)}
                    onMove={(delta) => onMoveLesson(lesson.id, delta)}
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        )}
      </div>

      {!readOnly && <AddLesson course={course} sectionId={section.id} />}
    </li>
  );
}

function LessonRow({
  course,
  lesson,
  readOnly,
  canUp,
  canDown,
  onMove,
}: {
  course: StudioCourse;
  lesson: Lesson;
  readOnly: boolean;
  canUp: boolean;
  canDown: boolean;
  onMove(delta: -1 | 1): void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: lesson.id, disabled: readOnly });
  const [open, setOpen] = useState(false);
  const update = useUpdateLesson(course.id);
  const remove = useDeleteLesson(course.id);
  const [flagError, setFlagError] = useState<string | null>(null);

  async function setPreview(isFreePreview: boolean) {
    setFlagError(null);
    try {
      await update.mutateAsync({
        lessonId: lesson.id,
        patch: { isFreePreview },
      });
    } catch (e) {
      setFlagError(studioErrorText(e));
    }
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("rounded-lg border border-border bg-background p-2 sm:p-3", isDragging && "relative z-10 opacity-80 shadow-lg")}
      aria-label={`Lesson ${lesson.title}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {!readOnly && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={`Reorder lesson ${lesson.title}`}
            className="grid size-11 shrink-0 cursor-grab touch-none place-items-center rounded-md text-muted-foreground outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60 md:size-9"
          >
            <GripVertical className="size-5" aria-hidden />
          </button>
        )}
        <div className="min-w-0 flex-1 basis-32">
          <p className="font-medium break-words">{lesson.title}</p>
          <p className="text-xs text-muted-foreground">
            {TYPE_LABEL[lesson.type]}
            {lesson.isRequired ? "" : ", optional"}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <label className="flex items-center gap-2 text-sm">
            <Switch
              size="sm"
              checked={lesson.isFreePreview}
              disabled={readOnly || update.isPending}
              onCheckedChange={(v) => void setPreview(v)}
              aria-label={`Free preview for ${lesson.title}`}
            />
            Free preview
          </label>
          {!readOnly && (
            <>
              <Button type="button" variant="outline" size="icon" aria-label={`Move lesson ${lesson.title} up`} disabled={!canUp} onClick={() => onMove(-1)}>
                <ArrowUp aria-hidden />
              </Button>
              <Button type="button" variant="outline" size="icon" aria-label={`Move lesson ${lesson.title} down`} disabled={!canDown} onClick={() => onMove(1)}>
                <ArrowDown aria-hidden />
              </Button>
            </>
          )}
          <Button type="button" variant="outline" size="sm" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            {open ? "Close" : readOnly ? "View" : "Edit"}
          </Button>
          {!readOnly && (
            <ConfirmButton
              label="Delete"
              name={`lesson ${lesson.title}`}
              question="Delete this lesson?"
              pending={remove.isPending}
              onConfirm={() => remove.mutate(lesson.id)}
            />
          )}
        </div>
      </div>
      {(flagError || remove.isError) && (
        <p role="alert" className="mt-2 text-sm text-error">
          {flagError ?? studioErrorText(remove.error)}
        </p>
      )}
      {open && (
        <div className="mt-3 border-t border-border pt-3">
          <LessonEditor course={course} lesson={lesson} readOnly={readOnly} />
        </div>
      )}
    </li>
  );
}

function AddLesson({ course, sectionId }: { course: StudioCourse; sectionId: string }) {
  const add = useAddLesson(course.id);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<LessonType>("VIDEO");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const name = title.trim();
    if (!name) return;
    setError(null);
    try {
      await add.mutateAsync({ sectionId, title: name, type });
      setTitle("");
    } catch (e) {
      setError(studioErrorText(e));
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-3 flex flex-col gap-2 border-t border-border pt-3 sm:flex-row sm:items-end" noValidate>
      <div className="flex flex-1 flex-col gap-1.5">
        <label className="text-sm font-medium" htmlFor={`lesson-title-${sectionId}`}>
          New lesson
        </label>
        <Input
          id={`lesson-title-${sectionId}`}
          value={title}
          maxLength={160}
          placeholder="Lesson title"
          className="h-11 text-base md:h-9"
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5 sm:w-40">
        <label className="text-sm font-medium" htmlFor={`lesson-type-${sectionId}`}>
          Type
        </label>
        <Select id={`lesson-type-${sectionId}`} value={type} onChange={(e) => setType(e.target.value as LessonType)}>
          {(Object.keys(TYPE_LABEL) as LessonType[]).map((t) => (
            <option key={t} value={t}>
              {TYPE_LABEL[t]}
            </option>
          ))}
        </Select>
      </div>
      <Button type="submit" variant="secondary" className="h-11 md:h-9" disabled={!title.trim() || add.isPending}>
        Add lesson
      </Button>
      {error && (
        <p role="alert" className="text-sm text-error sm:basis-full">
          {error}
        </p>
      )}
    </form>
  );
}
