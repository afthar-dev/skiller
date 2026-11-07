"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { SignInForm, safeNext, useSession } from "@/features/auth";

export default function SignInPage() {
  const params = useSearchParams();
  const router = useRouter();
  const { status } = useSession();
  const next = params.get("next");
  const signedOutNotice = params.get("reason") === "signed-out";

  useEffect(() => {
    if (status === "signedIn") router.replace(safeNext(next));
  }, [status, next, router]);

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Sign in to Skiller</h1>
        <p className="text-muted-foreground">Enter your email and we will send you a code.</p>
      </div>
      {signedOutNotice && (
        <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm">
          You were signed out. Sign in again to continue.
        </p>
      )}
      <SignInForm next={next} />
    </div>
  );
}
