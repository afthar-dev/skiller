"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { ErrorState, Loading } from "@/components/page-states";
import { useSession } from "./use-session";

/** Client gate for member screens. Signed-out visitors go to /sign-in?next=<path>. */
export function RequireAuth({ children }: { children: ReactNode }) {
  const { status, error, sessionLost, retry } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // After a lost session the provider has already redirected (with its message).
    if (status !== "signedOut" || sessionLost) return;
    const next = encodeURIComponent(pathname + window.location.search);
    router.replace(`/sign-in?next=${next}`);
  }, [status, sessionLost, pathname, router]);

  if (error && status !== "signedIn") return <ErrorState error={error} onRetry={() => void retry()} />;
  if (status === "loading") return <Loading label="Loading your account" />;
  if (status === "signedOut") return <Loading label="Taking you to sign in" />;
  return <>{children}</>;
}
