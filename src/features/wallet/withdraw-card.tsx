"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { rupeesToPaise } from "@/features/studio-courses";
import { ApiError } from "@/lib/api";
import { bpsToPercent, formatPaise } from "@/lib/money/format";
import { accountBlock, payoutErrorText } from "./helpers";
import type { PayoutAccount, Wallet } from "./types";
import { useWithdraw } from "./use-withdraw";

/** Ask for money. Whether it is allowed, how much, and the limits are the API's: this only types the amount and shows the answer. */
export function WithdrawCard({ wallet, account }: { wallet: Wallet; account: PayoutAccount | null }) {
  const id = useId();
  const { withdraw, pending, error, done } = useWithdraw();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  // Once the API says the account is under review, nothing is locked and Withdraw stays off, with its words, until the page is left.
  const underReview = error instanceof ApiError && error.code === "PAYOUT_ACCOUNT_UNDER_REVIEW" ? error.message : null;

  const reason = underReview ?? accountBlock(account);
  const blocked = reason !== null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (blocked) return;
    const paise = rupeesToPaise(text);
    if (paise === null || paise === "0") {
      setProblem("Enter an amount in rupees, such as 500 or 1250.50.");
      return;
    }
    setProblem(null);
    if (await withdraw(paise)) setText("");
  }

  return (
    <section aria-label="Withdraw" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
      <h2 className="font-display text-xl font-bold">Withdraw</h2>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={id}>Amount to withdraw (rupees)</Label>
          <Input id={id} inputMode="decimal" value={text} disabled={blocked} autoComplete="off" className="h-11 text-base md:h-9" onChange={(e) => setText(e.target.value)} />
          <p className="text-sm text-muted-foreground">
            It comes out of your available balance. Minimum withdrawal {formatPaise(wallet.minPayoutPaise)}. Tax deducted at source (TDS) of {bpsToPercent(wallet.tdsBps)}% is taken from each payout.
          </p>
        </div>
        <div>
          <Button type="submit" disabled={pending || blocked} aria-describedby={blocked ? `${id}-reason` : undefined}>
            {pending ? "Requesting" : "Withdraw"}
          </Button>
        </div>
        {reason && (
          <p id={`${id}-reason`} role="note" className="text-sm text-muted-foreground">
            {reason}
          </p>
        )}
        {problem && (
          <p role="alert" className="text-sm text-error">
            {problem}
          </p>
        )}
        {error !== null && underReview === null && (
          <p role="alert" className="text-sm text-error">
            {payoutErrorText(error)}
          </p>
        )}
        {done && (
          <p role="status" className="text-sm">
            Withdrawal requested for <strong>{formatPaise(done.amountPaise)}</strong>. It is locked until our team decides; you can follow it under Payouts.
          </p>
        )}
      </form>
    </section>
  );
}
