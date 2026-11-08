"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleCheck } from "lucide-react";
import Link from "next/link";
import { useEffect } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { api, unwrap } from "@/lib/api";

/** After a purchase or a free enrolment: My learning is refreshed and the learner is one tap from the first lesson. */
export function SuccessView({ courseSlug, orderId }: { courseSlug: string | null; orderId?: string | null }) {
  const queryClient = useQueryClient();

  useEffect(() => {
    void queryClient.invalidateQueries({ queryKey: ["me", "learning"] });
  }, [queryClient]);

  const course = useQuery({
    queryKey: ["checkout", "first-lesson", courseSlug],
    enabled: courseSlug !== null,
    retry: false,
    queryFn: async () => {
      const body = unwrap(await api.GET("/v1/learn/courses/{slug}", { params: { path: { slug: courseSlug as string } } }));
      return { title: body.course.title, firstLessonId: body.sections.flatMap((s) => s.lessons)[0]?.id ?? null };
    },
  });

  const target = courseSlug
    ? course.data?.firstLessonId
      ? { href: `/learn/${courseSlug}/lessons/${course.data.firstLessonId}`, label: "Start the first lesson" }
      : { href: `/learn/${courseSlug}`, label: "Go to the course" }
    : { href: "/learning", label: "Go to My learning" };

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 px-4 py-12 text-center">
      <CircleCheck className="size-14 text-primary" aria-hidden />
      <h1 className="font-display text-2xl font-extrabold">{orderId ? "Payment received" : "You are in"}</h1>
      <p className="text-muted-foreground">
        {course.data?.title ? `${course.data.title} is now in your learning.` : "The course is now in your learning."}
      </p>
      {courseSlug && course.isPending ? (
        <Loading label="Getting your course ready" />
      ) : (
        <Button asChild className="h-11 w-full text-base">
          <Link href={target.href}>{target.label}</Link>
        </Button>
      )}
      {orderId && (
        <Link href="/settings/orders" className="text-sm font-medium text-link underline-offset-4 hover:underline">
          View your orders
        </Link>
      )}
    </div>
  );
}
