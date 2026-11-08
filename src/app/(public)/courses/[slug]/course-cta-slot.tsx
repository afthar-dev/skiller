import { Button } from "@/components/ui/button";
import type { CourseDetail } from "@/features/catalog";
import { formatPaise } from "@/lib/money/format";

/**
 * PLACEHOLDER for the buy / enrol / continue button. Task 5 replaces this component's body with `<CourseCta course={course} />`
 * from `@/features/checkout` (it decides between Buy, Enrol free and Continue from `GET /v1/learn/courses/{slug}`).
 * The page puts it inside a bar fixed to the bottom of the screen on phones and inside the sticky side panel from 1024 px,
 * so the replacement should render just the button (and its checkout sheet), and may keep the price line.
 */
export function CourseCtaSlot({ course }: { course: CourseDetail }) {
  return (
    <div data-testid="course-cta-slot" className="flex items-center gap-3">
      <p className="font-display text-xl font-extrabold tabular-nums">{formatPaise(course.pricePaise, { free: true })}</p>
      <Button disabled className="h-11 flex-1">
        {course.pricePaise === "0" ? "Enrol for free" : "Buy course"}
      </Button>
    </div>
  );
}
