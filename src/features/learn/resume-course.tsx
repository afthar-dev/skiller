"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Empty, ErrorState, Loading } from "@/components/page-states";
import { isNoAccess } from "./access";
import { firstIncomplete } from "./next-lesson";
import { NoCourseAccess } from "./no-course-access";
import { useLearnCourse } from "./queries";

/** /learn/<slug>: goes to the first lesson not yet completed (the first lesson of a finished course). */
export function ResumeCourse({ slug }: { slug: string }) {
  const course = useLearnCourse(slug);
  const router = useRouter();
  const target = course.data ? firstIncomplete(course.data) : null;

  useEffect(() => {
    if (target) router.replace(`/learn/${slug}/lessons/${target.id}`);
  }, [target, slug, router]);

  if (course.isError && (!course.data || isNoAccess(course.error))) {
    return isNoAccess(course.error) ? <NoCourseAccess slug={slug} /> : <ErrorState error={course.error} onRetry={() => void course.refetch()} />;
  }
  if (course.data && !target) return <Empty title="No lessons yet" hint="The author has not added lessons to this course." />;
  return <Loading label="Opening your next lesson" />;
}
