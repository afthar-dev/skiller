"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { Loading } from "@/components/page-states";
import { setAccessToken } from "@/lib/api";
import {
  CodeForm,
  getChallenge,
  safeNext,
  setChallenge,
  subscribeChallenge,
  useSession,
  type VerifyResult,
} from "@/features/auth";

export default function SignInCodePage() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const { reload } = useSession();
  // The challenge is held in memory only; a hard reload loses it and sends the user back to sign-in.
  const challenge = useSyncExternalStore(subscribeChallenge, getChallenge, () => null);

  const done = useRef(false);
  const backHref = next ? `/sign-in?next=${encodeURIComponent(next)}` : "/sign-in";

  useEffect(() => {
    if (!challenge && !done.current) router.replace(backHref);
  }, [challenge, backHref, router]);

  if (!challenge) return <Loading />;

  async function onVerified(result: VerifyResult) {
    setAccessToken(result.accessToken);
    await reload();
    done.current = true;
    setChallenge(null);
    if (result.user.isNew) {
      router.replace(next ? `/onboarding?next=${encodeURIComponent(next)}` : "/onboarding");
    } else {
      router.replace(safeNext(next));
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Check your email</h1>
      </div>
      <CodeForm
        email={challenge.email}
        challengeId={challenge.challengeId}
        onVerified={onVerified}
        onChallenge={(challengeId) => setChallenge({ ...challenge, challengeId })}
        onBack={() => router.push(backHref)}
      />
    </div>
  );
}
