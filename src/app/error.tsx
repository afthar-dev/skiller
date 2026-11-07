"use client";

import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Logo />
      <div role="alert" className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Something went wrong</h1>
        <p className="text-muted-foreground">Please try again. If it keeps happening, tell us what you were doing.</p>
        {error.digest && <p className="text-xs text-muted-foreground">Reference: {error.digest}</p>}
      </div>
      <div>
        <Button size="lg" className="h-12 px-6" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}
