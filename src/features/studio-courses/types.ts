import type { paths } from "@/lib/api";

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type StudioCourse = Json<paths["/v1/studio/courses/{id}"]["get"]["responses"][200]>;
export type StudioCoursePage = Json<paths["/v1/studio/courses"]["get"]["responses"][200]>;
export type CourseStatus = StudioCourse["status"];
export type CoursePatch = paths["/v1/studio/courses/{id}"]["patch"]["requestBody"]["content"]["application/json"];
export type CreateCourseBody = paths["/v1/studio/courses"]["post"]["requestBody"]["content"]["application/json"];

export type Curriculum = Json<paths["/v1/studio/courses/{id}/curriculum"]["get"]["responses"][200]>;
export type Section = Curriculum["sections"][number];
export type Lesson = Section["lessons"][number];
export type LessonType = Lesson["type"];
export type LessonPatch = paths["/v1/studio/courses/{id}/lessons/{lessonId}"]["patch"]["requestBody"]["content"]["application/json"];
export type NewLesson = paths["/v1/studio/courses/{id}/lessons"]["post"]["requestBody"]["content"]["application/json"];
export type OrderBody = paths["/v1/studio/courses/{id}/order"]["put"]["requestBody"]["content"]["application/json"];

export type StudioQuiz = Json<paths["/v1/studio/courses/{id}/lessons/{lessonId}/quiz"]["get"]["responses"][200]>;
export type QuizBody = paths["/v1/studio/courses/{id}/lessons/{lessonId}/quiz"]["put"]["requestBody"]["content"]["application/json"];

export type Category = Json<paths["/v1/categories"]["get"]["responses"][200]>["items"][number];
export type MySubscription = Json<paths["/v1/subscriptions/me"]["get"]["responses"][200]>;
