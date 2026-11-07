"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { ApiError, api, fieldErrors, friendlyMessage, unwrap } from "@/lib/api";
import { safeNext } from "./safe-next";
import { useSession } from "./use-session";

const normalizeHandle = (value: string) => value.trim().replace(/^@/, "").toLowerCase();

const schema = z.object({
  displayName: z.string().trim().min(1, "Enter your name").max(80, "Keep it under 80 characters"),
  handle: z
    .string()
    .transform(normalizeHandle)
    .pipe(z.string().regex(/^[a-z0-9_]{3,30}$/, "3 to 30 characters: letters, digits and underscores")),
});

type Values = z.input<typeof schema>;

export function OnboardingForm({ next }: { next?: string | null }) {
  const router = useRouter();
  const { me, reload } = useSession();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Values, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { displayName: me?.profile.displayName ?? "", handle: me?.profile.handle ?? "" },
  });

  async function onSubmit(values: z.output<typeof schema>) {
    setFormError(null);
    try {
      unwrap(await api.PATCH("/v1/me/profile", { body: { displayName: values.displayName, handle: values.handle } }));
      await reload();
      router.replace(safeNext(next));
    } catch (e) {
      if (e instanceof ApiError && e.code === "HANDLE_TAKEN") {
        form.setError("handle", { message: "That handle is already taken. Try another." });
        return;
      }
      if (e instanceof ApiError && e.code === "HANDLE_RESERVED") {
        form.setError("handle", { message: "That handle is reserved. Try another." });
        return;
      }
      const fields = fieldErrors(e);
      const names = Object.keys(fields);
      if (names.length > 0) {
        for (const name of names) {
          if (name === "handle" || name === "displayName") form.setError(name, { message: fields[name] });
        }
        return;
      }
      setFormError(friendlyMessage(e));
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        <FormField
          control={form.control}
          name="displayName"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Your name</FormLabel>
              <FormControl>
                <Input {...field} autoComplete="name" className="h-12 text-base" />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="handle"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Handle</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  className="h-12 text-base"
                />
              </FormControl>
              <FormDescription>Your public address on Skiller. Letters, digits and underscores.</FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
        {formError && (
          <p role="alert" className="text-sm text-destructive">
            {formError}
          </p>
        )}
        <Button type="submit" size="lg" className="h-12" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? "Saving" : "Continue"}
        </Button>
      </form>
    </Form>
  );
}
