import { create } from "zustand";
import { api, formatApiError } from "../lib/api";

// Financial wallet scope, matched to the backend's routers (Oct 2026):
//
//   GET  /wallets/me         balance, pending_balance, lifetime_earned,
//                            lifetime_withdrawn, owner_type
//   GET  /wallets/ledger     array of ledger entries
//   GET  /withdrawals/me     array of withdrawals
//   POST /withdrawals/       {idempotency_key} only. The backend always
//                            withdraws the full available balance; any amount
//                            sent is ignored, so none is sent.
//   GET  /payout-account/me  404 "Payout account not found" when none is saved,
//                            403 for non-creators
//   PUT  /payout-account/me  every save resets is_verified to false
//
// A withdrawal needs an active AND verified payout account. The backend
// rejects unverified accounts with a 400, so the UI gates on both.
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
  processing: "bg-amber-500/10 text-amber-600",
  successful: "bg-emerald-500/10 text-emerald-600",
  completed: "bg-emerald-500/10 text-emerald-600",
  failed: "bg-secondary text-muted-foreground",
  rejected: "bg-secondary text-muted-foreground",
};

export const useWalletStore = create((set, get) => ({
  wallet: null,
  ledger: [],
  withdrawals: [],
  payoutAccount: null,

  // Whether the payout-account API exists at all on this backend. Kept as a
  // probe so an environment without the router degrades instead of erroring.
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
      const withdrawals = Array.isArray(data)
        ? data
        : Array.isArray(data?.withdrawals)
          ? data.withdrawals
          : [];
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
    set({ payoutLoading: true, payoutError: null });
    try {
      const { data } = await api.get("/payout-account/me");
      set({ payoutAccount: data || null, payoutSupported: true });
      return data || null;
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
        set({
          payoutAccount: null,
          payoutSupported: true,
          payoutError:
            formatApiError(detail) ||
            "Your account cannot access payout settings.",
        });
        return null;
      }

      set({
        payoutAccount: null,
        payoutSupported: false,
        payoutError:
          formatApiError(detail) || "Could not load payout details.",
      });
      return null;
    } finally {
      set({ payoutLoading: false });
    }
  },

  /**
   * Create or update the creator payout account.
   *
   * bank_account needs holder/account/IFSC, upi needs upi_id, and switching
   * type clears the other type's fields. The backend validates the IFSC and
   * UPI formats and resets verification on every save.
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
      set({ payoutAccount: data, payoutSupported: true, payoutError: null });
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
   * Request a withdrawal of the full available balance.
   *
   * The backend picks the amount, so the client never sends one. The
   * idempotency key is persisted and reused while a request keeps failing,
   * so a retry or double click stays a single withdrawal on the server.
   */
  requestWithdrawal: async () => {
    if (get().requesting) {
      throw new Error("A withdrawal request is already being submitted.");
    }
    set({ requesting: true, requestError: null });

    const idempotencyKey = readStoredKey() || newKey();
    writeStoredKey(idempotencyKey);

    try {
      const { data } = await api.post("/withdrawals/", {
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

  // Called by the auth store whenever the signed-in user changes.
  reset: () =>
    set({
      wallet: null,
      ledger: [],
      withdrawals: [],
      payoutAccount: null,
      payoutSupported: null,
      walletError: null,
      ledgerError: null,
      withdrawalsError: null,
      payoutError: null,
      requestError: null,
    }),
}));
