import type { Metadata } from "next";
import { ReviewQueue } from "@/features/admin-courses";

export const metadata: Metadata = { title: "Course review" };

export default function AdminCourseReviewPage() {
  return <ReviewQueue />;
}
