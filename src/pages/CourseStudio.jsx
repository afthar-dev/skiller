import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { formatApiError } from "../lib/api";
import { blankCourse } from "../lib/courseStudio";
import CourseStudioEditor from "../components/course-studio/CourseStudioEditor";
import { useCourseStore } from "../store/courseStore";

export default function CourseStudio() {
  const { courseId } = useParams();
  const isEditing = Boolean(courseId);
  const navigate = useNavigate();
  const fetchCourseStudio = useCourseStore((state) => state.fetchCourseStudio);
  const saveCourseStudio = useCourseStore((state) => state.saveCourseStudio);
  const studioLoading = useCourseStore((state) => state.studioLoading);
  const studioSaving = useCourseStore((state) => state.studioSaving);
  const clearStudioError = useCourseStore((state) => state.clearStudioError);
  const [course, setCourse] = useState(blankCourse);
  const [lessons, setLessons] = useState([]);
  const [initial, setInitial] = useState("");
  const [originalLessonIds, setOriginalLessonIds] = useState([]);
  const [errors, setErrors] = useState({});

  const snapshot = useMemo(
    () =>
      JSON.stringify({
        course,
        lessons: lessons.map(({ id, ...lesson }) => lesson),
      }),
    [course, lessons],
  );
  const dirty = Boolean(initial && initial !== snapshot);

  useEffect(() => {
    let active = true;

    if (!isEditing) {
      const nextInitial = JSON.stringify({ course: blankCourse, lessons: [] });
      setCourse(blankCourse);
      setLessons([]);
      setOriginalLessonIds([]);
      setErrors({});
      setInitial(nextInitial);
      clearStudioError();
      return () => {
        active = false;
      };
    }

    clearStudioError();
    (async () => {
      try {
        const studioData = await fetchCourseStudio(courseId);
        if (!active) return;
        setCourse(studioData.course);
        setLessons(studioData.lessons);
        setOriginalLessonIds(studioData.originalLessonIds);
        setErrors({});
        setInitial(
          JSON.stringify({
            course: studioData.course,
            lessons: studioData.lessons.map(({ id, ...lesson }) => lesson),
          }),
        );
      } catch (error) {
        if (!active) return;
        toast.error(
          formatApiError(error.response?.data?.detail) ||
            "Could not load this course.",
        );
        navigate("/dashboard/courses", { replace: true });
      }
    })();

    return () => {
      active = false;
    };
  }, [courseId, isEditing, fetchCourseStudio, clearStudioError, navigate]);

  useEffect(() => {
    const beforeUnload = (event) => {
      if (dirty) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [dirty]);

  const updateCourse = (patch) =>
    setCourse((value) => ({ ...value, ...patch }));

  const updateLesson = (index, patch) =>
    setLessons((items) =>
      items.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    );

  const removeLesson = (index) =>
    setLessons((items) =>
      items
        .filter((_, i) => i !== index)
        .map((lesson, i) => ({ ...lesson, order_index: i + 1 })),
    );

  const moveLesson = (index, direction) =>
    setLessons((items) => {
      const target = index + direction;
      if (target < 0 || target >= items.length) return items;
      const next = [...items];
      [next[index], next[target]] = [next[target], next[index]];
      return next.map((lesson, i) => ({ ...lesson, order_index: i + 1 }));
    });

  const addLesson = () =>
    setLessons((items) => [
      ...items,
      {
        title: "",
        description: "",
        youtube_url: "",
        notes_links: [],
        order_index: items.length + 1,
      },
    ]);

  const leave = () => {
    if (!dirty || window.confirm("Discard your unsaved course changes?")) {
      navigate("/dashboard/courses");
    }
  };

  const validate = () => {
    const next = {};
    if (!course.title.trim()) next.title = "A course title is required.";
    if (!course.description.trim()) {
      next.description = "A course description is required.";
    }
    if (Number(course.price) < 0) next.price = "Price cannot be negative.";
    lessons.forEach((lesson, index) => {
      if (
        !lesson.title.trim() ||
        !lesson.description.trim() ||
        !lesson.youtube_url.trim()
      ) {
        next[`lesson-${index}`] =
          "Title, description and YouTube URL are required for every lesson.";
      }
    });
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!validate()) {
      toast.error("Complete the highlighted fields first.");
      return;
    }

    try {
      await saveCourseStudio({
        courseId: isEditing ? courseId : null,
        course,
        lessons,
        originalLessonIds,
      });
      toast.success(isEditing ? "Course changes saved." : "Course published.");
      navigate("/dashboard/courses");
    } catch (error) {
      toast.error(
        formatApiError(error.response?.data?.detail) ||
          "Could not save course changes.",
      );
    }
  };

  if (isEditing && studioLoading) {
    return (
      <div className="py-20 text-center text-sm text-muted-foreground">
        Loading course studio...
      </div>
    );
  }

  return (
    <CourseStudioEditor
      course={course}
      lessons={lessons}
      errors={errors}
      dirty={dirty}
      saving={studioSaving}
      isEditing={isEditing}
      onCancel={leave}
      onSubmit={submit}
      onCourseChange={updateCourse}
      onAddLesson={addLesson}
      onLessonChange={updateLesson}
      onLessonMove={moveLesson}
      onLessonRemove={removeLesson}
    />
  );
}
