"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Empty } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { useSession } from "@/features/auth";

export default function HomePage() {
  const { me } = useSession();
  const firstName = me?.profile.displayName.trim().split(/\s+/)[0] ?? "";

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
          {firstName ? `Welcome, ${firstName}` : "Welcome"}
        </h1>
        <p className="mt-2 text-muted-foreground">Your learning, selling and profile will gather here.</p>
      </div>

      <section aria-labelledby="profile-h" className="rounded-xl border border-border p-5">
        <h2 id="profile-h" className="font-display text-lg font-bold">
          Your profile
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Add your experience, skills and portfolio so people can see what you do.
        </p>
        <Button asChild className="mt-4 h-11">
          <Link href={me ? `/u/${me.profile.handle}` : "/home"}>
            View your profile <ArrowRight aria-hidden />
          </Link>
        </Button>
      </section>

      <section aria-labelledby="learning-h" className="rounded-xl border border-border">
        <h2 id="learning-h" className="sr-only">
          Continue learning
        </h2>
        <Empty title="Nothing in progress yet" hint="Courses you start will show up here, ready to pick up where you left off." />
      </section>
    </div>
  );
}
