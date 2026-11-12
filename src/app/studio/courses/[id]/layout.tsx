import type { ReactNode } from "react";
import { BuilderShell } from "@/features/studio-courses";

type Props = { children: ReactNode; params: Promise<{ id: string }> };

export default async function CourseBuilderLayout({ children, params }: Props) {
  const { id } = await params;
  return <BuilderShell courseId={id}>{children}</BuilderShell>;
}
