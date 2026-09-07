import { create } from "zustand";
import { api, formatApiError } from "../lib/api";

// Financial wallet scope, verified against the deployed backend 05 Sep 2026:
//
//   GET  /wallets/me         200  balance, pending_balance, lifetime_earned,
//                                 lifetime_withdrawn, owner_type
//   GET  /wallets/ledger     200  array of ledger entries
//   GET  /withdrawals/me     200  array of withdrawals
//   POST /withdrawals/       400  {"detail":"Insufficient balance"} on an empty wallet
//   GET  /payout-account/me  404  {"detail":"Not Found"} - router is NOT deployed
//
// The legacy /wallet/me and /wallet/redeem routes are deliberately not used.
// The handoff marks them legacy, and /wallet/me returns 500 on the deployed
// backend. This store never derives money: balances and statuses are whatever
// the backend last said they were.

const WITHDRAWAL_KEY_STORAGE = "skiller_withdrawal_key";

const newKey = () => {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `wd-${Date.now()}-${Math.random().toString(16).slice(2)}`;
};

const readStoredKey = () => {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(WITHDRAWAL_KEY_STORAGE);
  } catch {
    return null;
  }
};

const writeStoredKey = (key) => {
  if (typeof window === "undefined") return;
  try {
    if (key) window.localStorage.setItem(WITHDRAWAL_KEY_STORAGE, key);
    else window.localStorage.removeItem(WITHDRAWAL_KEY_STORAGE);
  } catch {
    // A key that cannot be persisted still works for this page load.
  }
};

// Ledger rows carry a transaction_type but no signed amount, so nothing here
// decides whether a row is money in or money out. Amounts render unsigned and
// the type is shown as written by the backend.
export const LEDGER_LABELS = {
  withdrawal_pending: "Withdrawal requested",
  withdrawal_completed: "Withdrawal completed",
  withdrawal_released: "Withdrawal returned",
};

export const WITHDRAWAL_TONE = {
  pending: "bg-amber-500/10 text-amber-600",
  successful: "bg-emerald-500/10 text-emerald-600",
  failed: "bg-secondary text-muted-foreground",
};

export const useWalletStore = create((set, get) => ({
  wallet: null,
  ledger: [],
  withdrawals: [],
  payoutAccount: null,

  // Whether the payout-account API exists at all on this backend. The router is
  // currently unregistered, so the withdrawal form stays disabled and turns
  // itself on the moment the route starts answering.
  payoutSupported: null,

  walletLoading: false,
  ledgerLoading: false,
  withdrawalsLoading: false,
  payoutLoading: false,
  savingPayout: false,
  requesting: false,

  walletError: null,
  ledgerError: null,
  withdrawalsError: null,
  payoutError: null,
  requestError: null,

  clearRequestError: () => set({ requestError: null }),
  clearPayoutError: () => set({ payoutError: null }),

  fetchWallet: async () => {
    set({ walletLoading: true, walletError: null });
    try {
      const { data } = await api.get("/wallets/me");
      set({ wallet: data });
      return data;
    } catch (err) {
      set({
        walletError:
          formatApiError(err.response?.data?.detail) ||
          "Could not load your wallet.",
      });
      throw err;
    } finally {
      set({ walletLoading: false });
    }
  },

  fetchLedger: async () => {
    set({ ledgerLoading: true, ledgerError: null });
    try {
      const { data } = await api.get("/wallets/ledger");
      const ledger = Array.isArray(data)
        ? data
        : Array.isArray(data?.ledger)
          ? data.ledger
          : [];
      set({ ledger });
      return ledger;
    } catch (err) {
      set({
        ledgerError:
          formatApiError(err.response?.data?.detail) ||
          "Could not load your transactions.",
      });
      throw err;
    } finally {
      set({ ledgerLoading: false });
    }
  },

  fetchWithdrawals: async () => {
    set({ withdrawalsLoading: true, withdrawalsError: null });
    try {
      const { data } = await api.get("/withdrawals/me");
      const withdrawals = Array.isArray(data) ? data : [];
      set({ withdrawals });
      return withdrawals;
    } catch (err) {
      set({
        withdrawalsError:
          formatApiError(err.response?.data?.detail) ||
          "Could not load your withdrawals.",
      });
      throw err;
    } finally {
      set({ withdrawalsLoading: false });
    }
  },

  /**
   * Probe for payout support.
   *
   * A deployed router with no saved account answers 404 "Payout account not
   * found". An unregistered router answers FastAPI's generic 404 "Not Found".
   * Telling those apart is what lets the withdrawal form enable itself once the
   * backend ships the route, with no change here.
   */
  fetchPayoutAccount: async () => {
    set({ payoutLoading: true });
    try {
      const { data } = await api.get("/payout-account/me");
      set({ payoutAccount: data, payoutSupported: true });
      return data;
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;

      if (status === 404) {
        const routeMissing =
          typeof detail === "string" && /^not found$/i.test(detail.trim());
        set({ payoutAccount: null, payoutSupported: !routeMissing });
        return null;
      }

      // 403 means the route exists but this account may not use it.
      if (status === 403) {
        set({ payoutAccount: null, payoutSupported: true });
        return null;
      }

      set({ payoutAccount: null, payoutSupported: false });
      return null;
    } finally {
      set({ payoutLoading: false });
    }
  },

  /**
   * Create or update the creator payout account.
   *
   * UNVERIFIED. The payout-account router is not deployed (both GET and PUT
   * answer a generic 404), so this follows the handoff's documented contract
   * and has never been exercised. The handoff has already proved wrong about
   * this exact router, so treat the shapes here as provisional.
   *
   * Per the handoff: bank_account needs holder/account/IFSC, upi needs upi_id,
   * and switching type clears the other type's fields.
   */
  savePayoutAccount: async (form) => {
    set({ savingPayout: true, payoutError: null });

    const payload =
      form.payout_type === "upi"
        ? {
            payout_type: "upi",
            upi_id: form.upi_id?.trim() || null,
            account_holder_name: null,
            account_number: null,
            ifsc_code: null,
          }
        : {
            payout_type: "bank_account",
            account_holder_name: form.account_holder_name?.trim() || null,
            account_number: form.account_number?.trim() || null,
            ifsc_code: form.ifsc_code?.trim().toUpperCase() || null,
            upi_id: null,
          };

    try {
      const { data } = await api.put("/payout-account/me", payload);
      set({ payoutAccount: data, payoutSupported: true });
      return data;
    } catch (err) {
      const status = err.response?.status;
      const detail = err.response?.data?.detail;
      const routeMissing =
        status === 404 &&
        typeof detail === "string" &&
        /^not found$/i.test(detail.trim());

      if (routeMissing) {
        // Relaying the server's bare "Not Found" tells the user nothing.
        set({
          payoutSupported: false,
          payoutError:
            "Payout setup isn't available on the server yet, so these details can't be saved.",
        });
      } else {
        set({
          payoutError:
            formatApiError(detail) || "Could not save your payout details.",
        });
      }
      throw err;
    } finally {
      set({ savingPayout: false });
    }
  },

  loadAll: async () =>
    Promise.allSettled([
      get().fetchWallet(),
      get().fetchLedger(),
      get().fetchWithdrawals(),
      get().fetchPayoutAccount(),
    ]),

  /**
   * Request a withdrawal.
   *
   * The deployed WithdrawalRequest schema is {amount} only and ignores an
   * idempotency key, but one is sent and persisted anyway: the same key is
   * reused while a request keeps failing, so a retry of the same logical
   * withdrawal stays a single withdrawal once the backend honours it.
   */
  requestWithdrawal: async (amount) => {
    set({ requesting: true, requestError: null });

    const idempotencyKey = readStoredKey() || newKey();
    writeStoredKey(idempotencyKey);

    try {
      const { data } = await api.post("/withdrawals/", {
        amount: Number(amount),
        idempotency_key: idempotencyKey,
      });

      // This logical withdrawal is done; the next one gets a fresh key.
      writeStoredKey(null);

      // Balance and pending_balance both move on the server. Re-read rather
      // than adjusting anything locally.
      await Promise.allSettled([
        get().fetchWallet(),
        get().fetchWithdrawals(),
        get().fetchLedger(),
      ]);

      return data;
    } catch (err) {
      set({
        requestError:
          formatApiError(err.response?.data?.detail) ||
          "Could not request the withdrawal.",
      });
      throw err;
    } finally {
      set({ requesting: false });
    }
  },
}));
