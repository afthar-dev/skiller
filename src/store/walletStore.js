import { create } from "zustand";
import { api, formatApiError } from "../lib/api";

export const useWalletStore = create((set, get) => ({
  wallet: null,
  ledger: [],
  withdrawals: [],
  referrals: [],
  stats: { total: 0, rewarded: 0, pending: 0 },
  referralCode: null,
  rewardPerReferral: 500,
  loading: false,
  redeeming: false,
  withdrawing: false,
  error: null,

  clearError: () => set({ error: null }),

  fetchWallet: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.get("/wallet/me");
      set({
        wallet: data.wallet,
        ledger: data.ledger || [],
        referrals: data.referrals || [],
        stats: data.stats || { total: 0, rewarded: 0, pending: 0 },
        referralCode: data.referral_code,
        rewardPerReferral: data.reward_per_referral || 500,
      });
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to load wallet information";
      set({ error: message });
      throw err;
    } finally {
      set({ loading: false });
    }
  },

  fetchLedgerHistory: async () => {
    try {
      const { data } = await api.get("/wallets/ledger");
      set({ ledger: data });
      return data;
    } catch (err) {
      // Fallback if ledger route uses /wallet/me
      return get().ledger;
    }
  },

  fetchWithdrawals: async () => {
    try {
      const { data } = await api.get("/withdrawals/me");
      set({ withdrawals: data });
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to load withdrawal history";
      set({ error: message });
      return [];
    }
  },

  redeemTokens: async ({ amount, purpose }) => {
    set({ redeeming: true, error: null });
    try {
      const { data } = await api.post("/wallet/redeem", { amount: Number(amount), purpose });
      await get().fetchWallet();
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Token redemption failed";
      set({ error: message });
      throw err;
    } finally {
      set({ redeeming: false });
    }
  },

  requestWithdrawal: async ({ amount, payoutMethod = "UPI", payoutDetails = "" }) => {
    set({ withdrawing: true, error: null });
    try {
      const { data } = await api.post("/withdrawals/", {
        amount: Number(amount),
        payout_method: payoutMethod,
        payout_details: payoutDetails,
      });
      await get().fetchWallet();
      await get().fetchWithdrawals();
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Withdrawal request failed";
      set({ error: message });
      throw err;
    } finally {
      set({ withdrawing: false });
    }
  },
}));
