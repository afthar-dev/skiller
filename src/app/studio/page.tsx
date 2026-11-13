import { CourseList } from "@/features/studio-courses";
import { GigsSummary } from "@/features/studio-gigs";

export default function StudioHomePage() {
  return (
    <div className="flex flex-col gap-8">
      <CourseList />
      <GigsSummary />
    </div>
  );
}
