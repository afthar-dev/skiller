"use client";

import { useEffect } from "react";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { reportError, requestIdOf } from "@/lib/observability/report";

export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error);
  }, [error]);

  const reference = requestIdOf(error) ?? error.digest;
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Logo />
      <div role="alert" className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Something went wrong</h1>
        <p className="text-muted-foreground">Please try again. If it keeps happening, tell us what you were doing.</p>
        {reference && <p className="text-xs text-muted-foreground">Reference: {reference}</p>}
      </div>
      <div>
        <Button size="lg" className="h-12 px-6" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}
