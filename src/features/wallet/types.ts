import type { paths } from "@/lib/api";

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type Wallet = Json<paths["/v1/wallet/me"]["get"]["responses"][200]>;
export type LedgerPage = Json<paths["/v1/wallet/ledger"]["get"]["responses"][200]>;
export type LedgerLine = LedgerPage["items"][number];
export type PayoutPage = Json<paths["/v1/wallet/payouts"]["get"]["responses"][200]>;
export type Payout = PayoutPage["items"][number];
export type CurrentAccount = Json<paths["/v1/wallet/payout-account"]["get"]["responses"][200]>;
export type PayoutAccount = NonNullable<CurrentAccount["account"]>;
export type AccountBody = paths["/v1/wallet/payout-account"]["put"]["requestBody"]["content"]["application/json"];
