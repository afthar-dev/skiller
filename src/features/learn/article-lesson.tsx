import { Markdown } from "@/components/markdown";
import { CompleteButton } from "./complete-button";
import type { LessonContent } from "./types";

/** An article lesson: the author's Markdown, rendered safely, and Mark complete. */
export function ArticleLesson({ lesson }: { lesson: LessonContent }) {
  return (
    <div className="flex flex-col gap-6">
      {lesson.articleBody ? <Markdown source={lesson.articleBody} /> : <p className="text-sm text-muted-foreground">This lesson has no text yet.</p>}
      <CompleteButton lesson={lesson} />
    </div>
  );
}
