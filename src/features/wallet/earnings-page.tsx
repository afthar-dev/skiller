"use client";

import type { ReactNode } from "react";
import { ErrorState, Loading } from "@/components/page-states";
import { formatPaise, formatSignedPaise } from "@/lib/money/format";
import { LedgerList, PayoutsList } from "./history";
import { PayoutAccountCard } from "./payout-account";
import { usePayoutAccount, useWallet } from "./queries";
import { WithdrawCard } from "./withdraw-card";

function Balance({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-1 rounded-xl border border-border bg-card p-4">
      <p className="text-sm text-muted-foreground">{title}</p>
      <p className="font-display text-2xl font-bold">{children}</p>
      <p className="text-sm text-muted-foreground">{note}</p>
    </div>
  );
}

/** Studio earnings: what the API says you hold, how to withdraw it, where it goes, and the history of both. Nothing is added up here. */
export function EarningsPage() {
  const wallet = useWallet();
  const account = usePayoutAccount();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="font-display text-2xl font-bold">Earnings</h1>

      {wallet.isPending ? (
        <Loading label="Loading your earnings" />
      ) : wallet.isError ? (
        <ErrorState error={wallet.error} onRetry={() => void wallet.refetch()} />
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Balance title="Available" note="Ready to withdraw.">
              {formatSignedPaise(wallet.data.balances.available)}
            </Balance>
            <Balance title="Pending" note="From recent sales, released after the refund window.">
              {formatSignedPaise(wallet.data.balances.pending)}
            </Balance>
            <Balance title="In payout" note="Locked for withdrawals being processed.">
              {formatSignedPaise(wallet.data.balances.payoutLocked)}
            </Balance>
          </div>
          <p className="text-sm text-muted-foreground">
            {formatPaise(wallet.data.lifetimeEarnedPaise)} earned · {formatPaise(wallet.data.lifetimeWithdrawnPaise)} withdrawn so far
          </p>

          {account.isPending ? (
            <Loading label="Loading your payout account" />
          ) : account.isError ? (
            <ErrorState error={account.error} onRetry={() => void account.refetch()} />
          ) : (
            <div className="grid items-start gap-4 lg:grid-cols-2">
              <WithdrawCard wallet={wallet.data} account={account.data.account} />
              <PayoutAccountCard account={account.data.account} />
            </div>
          )}
        </>
      )}

      <PayoutsList />
      <LedgerList />
    </div>
  );
}
