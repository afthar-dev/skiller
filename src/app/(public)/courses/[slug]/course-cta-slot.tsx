import { CourseCta } from "@/features/checkout";
import type { CourseDetail } from "@/features/catalog";

/** The buy / enrol / continue control. The page puts it in a bar fixed to the bottom on phones and in the sticky side panel from 1024 px. */
export function CourseCtaSlot({ course }: { course: CourseDetail }) {
  return (
    <div data-testid="course-cta-slot">
      <CourseCta course={course} />
    </div>
  );
}
