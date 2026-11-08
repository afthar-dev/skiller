import Link from "next/link";
import { NoAccess } from "@/components/page-states";
import { Button } from "@/components/ui/button";

/** Shown where a learner is not (or no longer) allowed in: it points back to the course page, where they can buy or enrol again. */
export function NoCourseAccess({ slug }: { slug: string }) {
  return (
    <NoAccess
      title="You don't have access to this lesson"
      hint="You may not be enrolled in this course, or your access has ended."
      action={
        <Button asChild variant="outline" className="h-11">
          <Link href={`/courses/${slug}`}>Go to the course page</Link>
        </Button>
      }
    />
  );
}
