"use client";

import { useEffect } from "react";
import { reportError, requestIdOf } from "@/lib/observability/report";
import "./globals.css";

/** Replaces the root layout when it fails, so it brings its own <html> and <body> and uses nothing from the providers. */
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportError(error);
  }, [error]);

  const reference = requestIdOf(error) ?? error.digest;
  return (
    <html lang="en">
      <body>
        <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-6 px-4 py-10">
          <div role="alert" className="flex flex-col gap-2">
            <h1 className="text-3xl font-extrabold tracking-tight">Something went wrong</h1>
            <p>Please try again. If it keeps happening, tell us what you were doing.</p>
            {reference && <p className="text-xs">Reference: {reference}</p>}
          </div>
          <div>
            <button type="button" className="h-12 rounded-md bg-black px-6 text-white" onClick={reset}>
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
