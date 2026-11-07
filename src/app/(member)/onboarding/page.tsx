"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Loading } from "@/components/page-states";
import { OnboardingForm } from "@/features/auth";

function Onboarding() {
  const next = useSearchParams().get("next");
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Welcome to Skiller</h1>
        <p className="text-muted-foreground">Tell us what to call you. You can change this later.</p>
      </div>
      <OnboardingForm next={next} />
    </div>
  );
}

export default function OnboardingPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Onboarding />
    </Suspense>
  );
}
