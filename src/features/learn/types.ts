import type { paths } from "@/lib/api";

type JsonBody<Operation, Status extends number = 200> = Operation extends { responses: Record<Status, { content: { "application/json": infer Body } }> }
  ? Body
  : never;

export type LearnCourse = JsonBody<paths["/v1/learn/courses/{slug}"]["get"]>;
export type LearnSection = LearnCourse["sections"][number];
export type LearnLesson = LearnSection["lessons"][number];
export type LessonContent = JsonBody<paths["/v1/learn/lessons/{id}"]["get"]>;
export type LearningPage = JsonBody<paths["/v1/me/learning"]["get"]>;
export type Enrolment = LearningPage["items"][number];
export type ProgressResult = JsonBody<paths["/v1/learn/lessons/{id}/progress"]["put"]>;
export type Playback = JsonBody<paths["/v1/media/{id}/playback"]["get"]>;
export type LessonType = LearnLesson["type"];

/** Just enough of a lesson to link to it. */
export type LessonRef = { id: string; title: string; type: LessonType };
export type Quiz = JsonBody<paths["/v1/learn/quizzes/{id}"]["get"]>;
export type QuizQuestion = Quiz["questions"][number];
export type QuizAttempt = JsonBody<paths["/v1/learn/quizzes/{id}/attempts"]["post"], 201>;
export type QuestionsPage = JsonBody<paths["/v1/learn/lessons/{id}/questions"]["get"]>;
export type Question = QuestionsPage["items"][number];
export type AnswersPage = JsonBody<paths["/v1/learn/questions/{id}/answers"]["get"]>;
export type Answer = AnswersPage["items"][number];
