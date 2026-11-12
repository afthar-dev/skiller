"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "./controls";
import { LANGUAGES } from "./details-tab";
import { studioErrorText } from "./helpers";
import { useCategories, useCreateCourse } from "./queries";

/** A new course starts as a draft with a title, a category and a language; everything else is filled in the builder. */
export function CreateCourseDialog({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) {
  const router = useRouter();
  const create = useCreateCourse();
  const categories = useCategories();
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [language, setLanguage] = useState("en");
  const [problem, setProblem] = useState<string | null>(null);
  const titleId = useId();
  const catId = useId();
  const langId = useId();
  const chosenCategory = categoryId || categories.data?.[0]?.id || "";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    const name = title.trim();
    if (name.length < 3) return setProblem("Give the course a title of at least 3 characters.");
    if (!chosenCategory) return setProblem("Choose a category.");
    setProblem(null);
    try {
      const course = await create.mutateAsync({ title: name, categoryId: chosenCategory, language: language as never });
      onOpenChange(false);
      router.push(`/studio/courses/${course.id}/details`);
    } catch (e) {
      setProblem(studioErrorText(e));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Create a course</DialogTitle>
            <DialogDescription>It starts as a draft that only you can see. You can change all of this later.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={titleId}>Title</Label>
            <Input id={titleId} value={title} maxLength={120} className="h-11 text-base md:h-9" onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={catId}>Category</Label>
            <Select id={catId} value={chosenCategory} disabled={categories.isPending} onChange={(e) => setCategoryId(e.target.value)}>
              {categories.data?.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
            {categories.isError && <p className="text-sm text-error">Categories did not load. Close this and try again.</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={langId}>Language</Label>
            <Select id={langId} value={language} onChange={(e) => setLanguage(e.target.value)}>
              {LANGUAGES.map((l) => (
                <option key={l.value} value={l.value}>
                  {l.label}
                </option>
              ))}
            </Select>
          </div>
          {problem && (
            <p role="alert" className="text-sm text-error">
              {problem}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? "Creating" : "Create draft"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
