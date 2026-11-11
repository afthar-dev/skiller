import Link from "next/link";
import { Button } from "@/components/ui/button";

/** For a visitor who asked for something that needs an account (a lesson that is not a free preview). `next` is where they come back to. */
export function SignInPrompt({ next, title = "Sign in to open this lesson", hint = "You will come back here afterwards." }: { next: string; title?: string; hint?: string }) {
  return (
    <div className="flex flex-col items-center gap-3 p-10 text-center">
      <h2 className="font-display text-lg font-bold">{title}</h2>
      <p className="text-sm text-muted-foreground">{hint}</p>
      <Button asChild className="h-11">
        <Link href={`/sign-in?next=${encodeURIComponent(next)}`}>Sign in</Link>
      </Button>
    </div>
  );
}
