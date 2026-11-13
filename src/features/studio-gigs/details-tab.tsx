"use client";

import { useId } from "react";
import { Label } from "@/components/ui/label";
import { SaveBadge, Select, TextSave, useCategories } from "@/features/studio-courses";
import { useGigFields } from "./use-gig-fields";
import type { StudioGig } from "./types";

const parseTags = (text: string) => [...new Set(text.split(",").map((t) => t.trim().toLowerCase()).filter(Boolean))];

/** Title, description, category and tags. Each field saves when the seller leaves it. The limits are hints; the API is the judge. */
export function DetailsTab({ gig, locked }: { gig: StudioGig; locked: boolean }) {
  const fields = useGigFields(gig.id);
  const categories = useCategories();
  const catId = useId();

  return (
    <fieldset disabled={locked} className="flex min-w-0 max-w-2xl flex-col gap-5 disabled:opacity-90">
      <legend className="sr-only">Gig details</legend>
      <TextSave
        label="Title"
        value={gig.title}
        hint="What you offer, in a line. Up to 120 characters."
        state={fields.state("title")}
        onCommit={(text) => {
          const title = text.trim();
          if (title.length < 3) fields.fail("title", "A title needs at least 3 characters.");
          else void fields.save("title", { title });
        }}
      />
      <TextSave
        label="Description"
        value={gig.description}
        multiline
        rows={10}
        hint="Plain text; line breaks are kept. HTML and unusual links are not allowed. Up to 10,000 characters."
        state={fields.state("description")}
        issues={fields.issues("description")}
        onCommit={(text) => void fields.save("description", { description: text })}
      />
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={catId}>Category</Label>
          <SaveBadge state={fields.state("categoryId")} />
        </div>
        <Select id={catId} value={gig.categoryId} onChange={(e) => void fields.save("categoryId", { categoryId: e.target.value })}>
          {categories.data?.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
          {categories.data && !categories.data.some((c) => c.id === gig.categoryId) && <option value={gig.categoryId}>Current category</option>}
        </Select>
      </div>
      <TextSave
        label="Tags"
        value={gig.tags.join(", ")}
        hint="Words buyers search for, separated by commas. Up to 10, each up to 30 characters."
        state={fields.state("tags")}
        onCommit={(text) => void fields.save("tags", { tags: parseTags(text) })}
      />
    </fieldset>
  );
}
