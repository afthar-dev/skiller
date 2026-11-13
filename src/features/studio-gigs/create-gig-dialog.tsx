"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, useCategories } from "@/features/studio-courses";
import { rupeesToPaise } from "@/lib/money/rupees";
import { gigErrorText } from "./helpers";
import { useCreateGig } from "./queries";

/** A whole number typed in a box, or null. */
export function wholeNumber(text: string): number | null {
  return /^\s*\d{1,4}\s*$/.test(text) ? Number(text) : null;
}

/** A new gig starts as a draft with a title, a category and the Basic package (the API wants one); everything else is filled in the builder. */
export function CreateGigDialog({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) {
  const router = useRouter();
  const create = useCreateGig();
  const categories = useCategories();
  const [title, setTitle] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [price, setPrice] = useState("");
  const [days, setDays] = useState("3");
  const [revisions, setRevisions] = useState("1");
  const [problem, setProblem] = useState<string | null>(null);
  const titleId = useId();
  const catId = useId();
  const priceId = useId();
  const daysId = useId();
  const revId = useId();
  const chosenCategory = categoryId || categories.data?.[0]?.id || "";

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (create.isPending) return;
    const name = title.trim();
    if (name.length < 3) return setProblem("Give the gig a title of at least 3 characters.");
    if (!chosenCategory) return setProblem("Choose a category.");
    const pricePaise = rupeesToPaise(price);
    if (pricePaise === null) return setProblem("Enter the Basic price in rupees, for example 1500 or 1500.50.");
    const deliveryDays = wholeNumber(days);
    if (deliveryDays === null || deliveryDays < 1) return setProblem("Enter how many days the Basic package takes, as a whole number.");
    const revisionCount = wholeNumber(revisions);
    if (revisionCount === null) return setProblem("Enter how many revisions the Basic package includes, as a whole number. 0 is allowed.");
    setProblem(null);
    try {
      const gig = await create.mutateAsync({
        title: name,
        categoryId: chosenCategory,
        packages: [{ tier: "BASIC", name: "Basic", pricePaise, deliveryDays, revisions: revisionCount }],
      });
      onOpenChange(false);
      router.push(`/studio/gigs/${gig.id}`);
    } catch (e) {
      setProblem(gigErrorText(e));
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Create a gig</DialogTitle>
            <DialogDescription>It starts as a draft that only you can see. Add the picture, description and other packages next.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={titleId}>Title</Label>
            <Input id={titleId} value={title} className="h-11 text-base md:h-9" onChange={(e) => setTitle(e.target.value)} />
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
          <fieldset className="grid gap-3 sm:grid-cols-3">
            <legend className="mb-1.5 text-sm font-medium">Basic package</legend>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={priceId}>Price in rupees</Label>
              <Input id={priceId} inputMode="decimal" value={price} className="h-11 text-base md:h-9" onChange={(e) => setPrice(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={daysId}>Delivery in days</Label>
              <Input id={daysId} inputMode="numeric" value={days} className="h-11 text-base md:h-9" onChange={(e) => setDays(e.target.value)} />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={revId}>Revisions</Label>
              <Input id={revId} inputMode="numeric" value={revisions} className="h-11 text-base md:h-9" onChange={(e) => setRevisions(e.target.value)} />
            </div>
          </fieldset>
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
