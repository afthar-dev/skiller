"use client";

import { Empty, ErrorState, Loading } from "@/components/page-states";
import { Button } from "@/components/ui/button";
import { formatPaise, formatSignedPaise } from "@/lib/money/format";
import { dateOf, dateTimeOf, LEDGER_KIND, PAYOUT_STATUS } from "./helpers";
import { useLedger, usePayouts } from "./queries";
import type { Payout } from "./types";

function PayoutItem({ payout }: { payout: Payout }) {
  const status = PAYOUT_STATUS[payout.status];
  return (
    <li className="flex flex-col gap-1 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-medium">{formatPaise(payout.amountPaise)}</p>
        <span data-testid="payout-status" className="rounded-full border border-border px-2 py-0.5 text-xs font-medium">
          {status.label}
        </span>
      </div>
      <p className="text-sm text-muted-foreground">
        Tax withheld {formatPaise(payout.tdsPaise)}, you receive {formatPaise(payout.netPaise)} by {payout.mode}
      </p>
      <p className="text-sm text-muted-foreground">{status.hint}</p>
      {payout.utr && <p className="text-sm">Bank reference (UTR) {payout.utr}</p>}
      {payout.failureReason && <p className="text-sm text-error">{payout.failureReason}</p>}
      <p className="text-xs text-muted-foreground">
        Requested <time dateTime={payout.createdAt}>{dateTimeOf(payout.createdAt)}</time>
        {payout.paidAt && (
          <>
            , paid <time dateTime={payout.paidAt}>{dateOf(payout.paidAt)}</time>
          </>
        )}
      </p>
    </li>
  );
}

export function PayoutsList() {
  const payouts = usePayouts();
  const items = payouts.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section aria-labelledby="payouts-heading" className="flex flex-col gap-2">
      <h2 id="payouts-heading" className="font-display text-xl font-bold">
        Payouts
      </h2>
      {payouts.isPending ? (
        <Loading label="Loading payouts" />
      ) : payouts.isError ? (
        <ErrorState error={payouts.error} onRetry={() => void payouts.refetch()} />
      ) : items.length === 0 ? (
        <Empty title="No payouts yet" hint="Withdrawals you request show up here with their progress." />
      ) : (
        <>
          <ul aria-label="Payouts" className="divide-y divide-border">
            {items.map((p) => (
              <PayoutItem key={p.id} payout={p} />
            ))}
          </ul>
          {payouts.hasNextPage && (
            <Button type="button" variant="outline" className="self-start" disabled={payouts.isFetchingNextPage} onClick={() => void payouts.fetchNextPage()}>
              {payouts.isFetchingNextPage ? "Loading" : "Show more payouts"}
            </Button>
          )}
        </>
      )}
    </section>
  );
}

export function LedgerList() {
  const ledger = useLedger();
  const items = ledger.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <section aria-labelledby="ledger-heading" className="flex flex-col gap-2">
      <h2 id="ledger-heading" className="font-display text-xl font-bold">
        Ledger
      </h2>
      {ledger.isPending ? (
        <Loading label="Loading your ledger" />
      ) : ledger.isError ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : items.length === 0 ? (
        <Empty title="No earnings yet" hint="Sales of your courses show up here." />
      ) : (
        <>
          <ul aria-label="Ledger" className="divide-y divide-border">
            {items.map((l) => (
              <li key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div className="min-w-0">
                  <p className="text-sm break-words">{l.description}</p>
                  <p className="text-xs text-muted-foreground">
                    {LEDGER_KIND[l.kind] ?? l.kind} · <time dateTime={l.createdAt}>{dateTimeOf(l.createdAt)}</time>
                  </p>
                </div>
                <p className="font-medium">{formatSignedPaise(l.amountPaise)}</p>
              </li>
            ))}
          </ul>
          {ledger.hasNextPage && (
            <Button type="button" variant="outline" className="self-start" disabled={ledger.isFetchingNextPage} onClick={() => void ledger.fetchNextPage()}>
              {ledger.isFetchingNextPage ? "Loading" : "Show more"}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
