import { create } from "zustand";
import { api, formatApiError } from "../lib/api";

// Admin scope, matched to the backend's routers (Oct 2026). Every route below
// is admin-only on the server; the client-side guard only hides the page.
//
//   GET  /admin/stats                         {users, courses, revenue, withdrawals}
//   GET  /admin/withdrawals                   see note below
//   POST /admin/withdrawals/{id}/approve      {payout_reference, payout_provider, remarks}
//   POST /admin/withdrawals/{id}/reject       {remarks} (the rejection reason)
//
// Known backend issue: two routers register GET /api/admin/withdrawals. The
// older one is included first and wins, so the live response is a bare array
// of PENDING withdrawals with no creator name or email, and ?status= is
// ignored. Both shapes are accepted here so the page keeps working once the
// duplicate route is removed.
//
// Like the wallet store, nothing here derives money. Totals come from the
// backend's stats; the page never estimates commission or creator share.

const errorMessage = (error, fallback) =>
  formatApiError(error?.response?.data?.detail) || error?.message || fallback;

const toList = (data) => {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.withdrawals)) return data.withdrawals;
  if (Array.isArray(data?.items)) return data.items;
  return [];
};

export const useAdminStore = create((set, get) => ({
  stats: null,
  withdrawals: [],

  statsLoading: false,
  withdrawalsLoading: false,
  // Id of the withdrawal an approve/reject is in flight for, so only that
  // card locks while the rest of the queue stays usable.
  actionId: null,

  statsError: null,
  withdrawalsError: null,

  fetchStats: async () => {
    set({ statsLoading: true, statsError: null });
    try {
      const { data } = await api.get("/admin/stats");
      set({ stats: data });
      return data;
    } catch (err) {
      set({ statsError: errorMessage(err, "Could not load platform stats.") });
      throw err;
    } finally {
      set({ statsLoading: false });
    }
  },

  fetchWithdrawals: async () => {
    set({ withdrawalsLoading: true, withdrawalsError: null });
    try {
      const { data } = await api.get("/admin/withdrawals");
      const withdrawals = toList(data);
      set({ withdrawals });
      return withdrawals;
    } catch (err) {
      set({
        withdrawalsError: errorMessage(
          err,
          "Could not load withdrawal requests.",
        ),
      });
      throw err;
    } finally {
      set({ withdrawalsLoading: false });
    }
  },

  loadAll: async () =>
    Promise.allSettled([get().fetchStats(), get().fetchWithdrawals()]),

  /**
   * Record a payout the admin has ALREADY sent by bank or UPI. The backend
   * only records it; no money moves from this call.
   */
  approveWithdrawal: async (id, { reference, remarks }) => {
    const payoutReference = reference?.trim();
    if (!payoutReference) {
      throw new Error("Enter the bank or UPI transaction reference.");
    }
    if (get().actionId) {
      throw new Error("Another request is still being processed.");
    }

    set({ actionId: id });
    try {
      const { data } = await api.post(
        `/admin/withdrawals/${encodeURIComponent(id)}/approve`,
        {
          payout_reference: payoutReference,
          payout_provider: "manual",
          remarks: remarks?.trim() || null,
        },
      );
      await get().loadAll();
      return data;
    } catch (err) {
      throw new Error(errorMessage(err, "Could not approve the withdrawal."));
    } finally {
      set({ actionId: null });
    }
  },

  /** Reject a pending request. The backend releases the reserved funds. */
  rejectWithdrawal: async (id, reason) => {
    const remarks = reason?.trim();
    if (!remarks) {
      throw new Error("Enter a rejection reason for the creator.");
    }
    if (get().actionId) {
      throw new Error("Another request is still being processed.");
    }

    set({ actionId: id });
    try {
      const { data } = await api.post(
        `/admin/withdrawals/${encodeURIComponent(id)}/reject`,
        { remarks },
      );
      await get().loadAll();
      return data;
    } catch (err) {
      throw new Error(errorMessage(err, "Could not reject the withdrawal."));
    } finally {
      set({ actionId: null });
    }
  },

  // Called by the auth store whenever the signed-in user changes.
  reset: () =>
    set({
      stats: null,
      withdrawals: [],
      statsError: null,
      withdrawalsError: null,
    }),
}));
