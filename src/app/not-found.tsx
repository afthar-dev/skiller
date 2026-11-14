import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";

// Next marks a not-found page noindex itself; the title is ours.
export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <Logo />
      <div className="flex flex-col gap-2">
        <p className="font-display text-7xl font-black tracking-tight text-link">404</p>
        <h1 className="font-display text-3xl font-extrabold tracking-tight">We could not find that page</h1>
        <p className="text-muted-foreground">It may have moved, or the address may be mistyped.</p>
      </div>
      <div>
        <Button asChild size="lg" className="h-12 px-6">
          <Link href="/">Go to Skiller</Link>
        </Button>
      </div>
    </main>
  );
}
