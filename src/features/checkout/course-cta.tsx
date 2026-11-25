"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import type { CourseDetail } from "@/features/catalog";
import { useSession } from "@/features/auth";
import { ApiError, api, friendlyMessage, unwrap } from "@/lib/api";
import { formatPaise } from "@/lib/money/format";
import { CheckoutSheet } from "./checkout-sheet";
import { useCheckout } from "./use-checkout";

const CONFIRM_POLL_MS = 10_000;

type Course = Pick<CourseDetail, "id" | "slug" | "title" | "pricePaise">;

const successUrl = (slug: string, orderId?: string | null) => {
  const params = new URLSearchParams({ course: slug });
  if (orderId) params.set("order", orderId);
  return `/checkout/success?${params.toString()}`;
};

/** Whether the signed-in learner may open the course: `GET /v1/learn/courses/{slug}` answers 200 for them and 403 COURSE_NOT_ENROLLED for anyone else. */
function useCourseAccess(slug: string, enabled: boolean, pollMs: number | false = false) {
  return useQuery({
    queryKey: ["checkout", "access", slug],
    enabled,
    // While a payment is still being confirmed the webhook may unlock the course at any moment: look again now and then.
    refetchInterval: pollMs,
    queryFn: async (): Promise<{ access: "ENROLLED" | "AUTHOR" | "PREVIEW" | "REVIEW" } | null> => {
      try {
        const body = unwrap(await api.GET("/v1/learn/courses/{slug}", { params: { path: { slug } } }));
        return { access: body.access };
      } catch (e) {
        if (e instanceof ApiError && e.status === 403 && e.code === "COURSE_NOT_ENROLLED") return null;
        throw e;
      }
    },
  });
}

/**
 * The buy / enrol / continue control of the course page: the price and one button. Signed out: Sign in to buy. Enrolled: Continue
 * learning. Free: Enrol free. Paid: the checkout sheet.
 */
export function CourseCta({ course }: { course: Course }) {
  const { status, error: sessionError, retry: retrySession } = useSession();
  const router = useRouter();
  const queryClient = useQueryClient();
  const signedIn = status === "signedIn";
  const isFree = course.pricePaise === "0";
  const checkout = useCheckout({ type: "COURSE", id: course.id, slug: course.slug });
  const access = useCourseAccess(course.slug, signedIn, checkout.state === "confirming" ? CONFIRM_POLL_MS : false);
  const [sheetOpen, setSheetOpen] = useState(false);

  const enrol = useMutation({
    mutationFn: async () => unwrap(await api.POST("/v1/courses/{slug}/enrol", { params: { path: { slug: course.slug } } })),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["me", "learning"] }),
        queryClient.invalidateQueries({ queryKey: ["checkout", "access", course.slug] }),
      ]);
      router.push(successUrl(course.slug));
    },
  });

  useEffect(() => {
    if (checkout.state === "success") router.push(successUrl(course.slug, checkout.orderId));
  }, [checkout.state, checkout.orderId, course.slug, router]);

  const price = (
    <p className="font-display text-xl font-extrabold tabular-nums lg:text-3xl">{formatPaise(course.pricePaise, { free: true })}</p>
  );
  const row = "flex items-center gap-3 lg:flex-col lg:items-stretch";
  const button = "h-11 flex-1 text-base lg:flex-none";

  if (status === "loading" && sessionError) {
    // Restoring the session failed (the refresh kept losing a race, or the network dropped) and the provider stays "loading": never leave
    // the visitor on a disabled button.
    return (
      <div className="flex flex-col gap-2">
        <div className={row}>
          {price}
          <Button variant="outline" className={button} onClick={() => void retrySession()}>
            Try again
          </Button>
        </div>
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(sessionError)}
        </p>
      </div>
    );
  }

  if (status === "loading") {
    return (
      <div className={row} aria-busy="true">
        {price}
        <Button disabled className={button}>
          Loading
        </Button>
      </div>
    );
  }

  if (!signedIn) {
    const next = encodeURIComponent(`/courses/${course.slug}`);
    return (
      <div className={row}>
        {price}
        <Button asChild className={button}>
          <Link href={`/sign-in?next=${next}`}>{isFree ? "Sign in to enrol" : "Sign in to buy"}</Link>
        </Button>
      </div>
    );
  }

  if (access.isPending) {
    return (
      <div className={row} aria-busy="true">
        {price}
        <Button disabled className={button}>
          Checking
        </Button>
      </div>
    );
  }

  if (access.isError) {
    return (
      <div className="flex flex-col gap-2">
        <div className={row}>
          {price}
          <Button variant="outline" className={button} onClick={() => void access.refetch()}>
            Try again
          </Button>
        </div>
        <p role="alert" className="text-sm text-error">
          {friendlyMessage(access.error)}
        </p>
      </div>
    );
  }

  if (access.data) {
    return (
      <div className={row}>
        {price}
        <Button asChild className={button}>
          <Link href={`/learn/${course.slug}`}>{access.data.access === "ENROLLED" ? "Continue learning" : "Open course"}</Link>
        </Button>
      </div>
    );
  }

  if (isFree) {
    return (
      <div className="flex flex-col gap-2">
        <div className={row}>
          {price}
          <Button className={button} disabled={enrol.isPending || enrol.isSuccess} onClick={() => enrol.mutate()}>
            {enrol.isPending ? "Enrolling" : "Enrol free"}
          </Button>
        </div>
        {enrol.isError && (
          <p role="alert" className="text-sm text-error">
            {friendlyMessage(enrol.error)}
          </p>
        )}
      </div>
    );
  }

  return (
    <>
      <div className={row}>
        {price}
        <Button className={button} onClick={() => setSheetOpen(true)}>
          {checkout.state === "confirming" ? "Confirming payment" : checkout.state === "undeliverable" ? "Refund on its way" : "Buy course"}
        </Button>
      </div>
      <CheckoutSheet
        // The Razorpay window cannot be used while this modal sheet traps focus, so the sheet steps aside while it is open.
        open={sheetOpen && checkout.state !== "paying"}
        onOpenChange={setSheetOpen}
        course={course}
        checkout={checkout}
      />
    </>
  );
}
