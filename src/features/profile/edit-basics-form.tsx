"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { fieldErrors, friendlyMessage } from "@/lib/api";
import { useUpdateProfile } from "./queries";
import { basicsSchema, orNull } from "./schemas";
import type { PublicProfile } from "./types";

type Values = z.input<typeof basicsSchema>;
const NAMES: (keyof Values)[] = ["displayName", "headline", "about", "location"];

export function EditBasicsForm({ profile }: { profile: Pick<PublicProfile, "displayName" | "headline" | "about" | "location"> }) {
  const update = useUpdateProfile();
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const form = useForm<Values, unknown, z.output<typeof basicsSchema>>({
    resolver: zodResolver(basicsSchema),
    defaultValues: {
      displayName: profile.displayName,
      headline: profile.headline ?? "",
      about: profile.about ?? "",
      location: profile.location ?? "",
    },
  });

  async function onSubmit(values: z.output<typeof basicsSchema>) {
    setFormError(null);
    setSaved(false);
    try {
      await update.mutateAsync({
        displayName: values.displayName,
        headline: orNull(values.headline),
        about: orNull(values.about),
        location: orNull(values.location),
      });
      setSaved(true);
    } catch (e) {
      const fields = fieldErrors(e);
      const known = NAMES.filter((n) => fields[n]);
      if (known.length > 0) known.forEach((n) => form.setError(n, { message: fields[n] }));
      else setFormError(friendlyMessage(e));
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4" onChange={() => setSaved(false)}>
        <FormField
          control={form.control}
          name="displayName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input {...field} autoComplete="name" maxLength={80} className="h-12 text-base" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="headline"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Headline</FormLabel>
              <FormControl>
                <Input {...field} maxLength={120} placeholder="Motion designer and teacher" className="h-12 text-base" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="location"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Location</FormLabel>
              <FormControl>
                <Input {...field} maxLength={80} autoComplete="address-level2" className="h-12 text-base" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="about"
          render={({ field }) => (
            <FormItem>
              <FormLabel>About</FormLabel>
              <FormControl>
                <Textarea {...field} maxLength={5000} rows={6} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}
        {saved && (
          <p role="status" className="text-sm">
            Saved
          </p>
        )}
        <Button type="submit" size="lg" className="h-12" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Saving" : "Save"}
        </Button>
      </form>
    </Form>
  );
}
