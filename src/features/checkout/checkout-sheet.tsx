"use client";

import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatPaise } from "@/lib/money/format";
import { checkoutMessage, type useCheckout } from "./use-checkout";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  course: { title: string; pricePaise: string };
  checkout: ReturnType<typeof useCheckout>;
};

/**
 * The one checkout screen: the price, an optional coupon, Pay. The total comes from the API once the order exists; the app never
 * works out a discount itself.
 */
export function CheckoutSheet({ open, onOpenChange, course, checkout }: Props) {
  const { state, error, started, start } = checkout;
  const [coupon, setCoupon] = useState("");
  const [paidWith, setPaidWith] = useState("");
  const couponId = useId();
  const errorId = useId();
  const busy = state === "starting" || state === "paying" || state === "verifying";
  const code = coupon.trim();
  const totalKnown = started !== null && paidWith === code;

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setPaidWith(code);
    void start(code || undefined);
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto w-full max-w-md gap-0 rounded-t-2xl pb-[max(1rem,env(safe-area-inset-bottom))]">
        <SheetHeader className="pr-12">
          <SheetTitle className="font-display text-lg font-bold">Checkout</SheetTitle>
          <SheetDescription>{course.title}</SheetDescription>
        </SheetHeader>

        {state === "undeliverable" ? (
          <div className="flex flex-col gap-3 px-4 pb-4">
            <p role="alert" className="font-semibold">
              {error !== null ? checkoutMessage(error) : "Your payment went through, but the course could not be unlocked."}
            </p>
            <Button asChild className="h-11">
              <Link href="/settings/orders">See your orders</Link>
            </Button>
          </div>
        ) : state === "confirming" ? (
          <div className="flex flex-col gap-3 px-4 pb-4">
            <p className="font-semibold">Payment received, confirming</p>
            <p className="text-sm text-muted-foreground">
              Your bank has taken the payment and we are waiting for the final confirmation. This can take a few minutes. The course
              appears in your learning as soon as it is confirmed.
            </p>
            <Button asChild className="h-11">
              <Link href="/settings/orders">See your orders</Link>
            </Button>
          </div>
        ) : state === "verifying" ? (
          <Loading label="Confirming your payment" />
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-4 px-4 pb-4" noValidate>
            <dl className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="text-muted-foreground">Price</dt>
                <dd className="font-semibold tabular-nums">{formatPaise(course.pricePaise)}</dd>
              </div>
              {totalKnown && (
                <div className="flex items-center justify-between gap-3 border-t border-border pt-2 text-base">
                  <dt className="font-semibold">Total to pay</dt>
                  <dd className="font-display font-extrabold tabular-nums">{formatPaise(started.amountPaise)}</dd>
                </div>
              )}
            </dl>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor={couponId}>Coupon code (optional)</Label>
              <Input
                id={couponId}
                value={coupon}
                onChange={(e) => setCoupon(e.target.value)}
                disabled={busy}
                autoCapitalize="characters"
                autoComplete="off"
                spellCheck={false}
                className="h-11 uppercase"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
              />
              {!totalKnown && <p className="text-xs text-muted-foreground">The total, with any coupon, is confirmed when you press Pay.</p>}
            </div>

            {error !== null && (
              <p id={errorId} role="alert" className="text-sm text-error">
                {checkoutMessage(error)}
              </p>
            )}

            <p className="text-xs text-muted-foreground">
              By paying you agree to the{" "}
              <Link href="/legal/terms" target="_blank" rel="noopener" className="underline underline-offset-4">
                Terms
              </Link>{" "}
              and the{" "}
              <Link href="/legal/refunds" target="_blank" rel="noopener" className="underline underline-offset-4">
                Refund Policy
              </Link>
              .
            </p>

            <Button type="submit" className="h-11 w-full text-base" disabled={busy}>
              {state === "starting" ? "Preparing" : state === "paying" ? "Waiting for payment" : code ? "Pay" : `Pay ${formatPaise(course.pricePaise)}`}
            </Button>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
