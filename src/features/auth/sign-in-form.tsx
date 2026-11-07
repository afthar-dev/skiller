"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { api, fieldErrors, friendlyMessage, unwrap } from "@/lib/api";
import { setChallenge } from "./challenge-store";

const schema = z.object({
  email: z.string().trim().min(1, "Enter your email").max(254).email("Enter a valid email address"),
});

export function SignInForm({ next, initialEmail = "" }: { next?: string | null; initialEmail?: string }) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { email: initialEmail },
  });

  async function onSubmit({ email }: z.infer<typeof schema>) {
    setFormError(null);
    try {
      const res = unwrap(await api.POST("/v1/auth/otp/request", { body: { email } }));
      setChallenge({ challengeId: res.challengeId, email });
      router.push(next ? `/sign-in/code?next=${encodeURIComponent(next)}` : "/sign-in/code");
    } catch (e) {
      const fields = fieldErrors(e);
      if (fields.email) form.setError("email", { message: fields.email });
      else setFormError(friendlyMessage(e));
    }
  }

  const submitting = form.formState.isSubmitting;

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email address</FormLabel>
              <FormControl>
                <Input
                  {...field}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                  placeholder="you@example.com"
                  className="h-12 text-base"
                />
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
        <Button type="submit" size="lg" className="h-12" disabled={submitting}>
          {submitting ? "Sending code" : "Email me a code"}
        </Button>
        <p className="text-center text-xs text-muted-foreground">
          No password. We email a 6-digit code, and new accounts are created automatically.
        </p>
      </form>
    </Form>
  );
}
