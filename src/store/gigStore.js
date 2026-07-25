import { create } from "zustand";
import { api, formatApiError } from "../lib/api";

export const useGigStore = create((set, get) => ({
  gigs: [],
  myGigs: [],
  activeGig: null,
  applicants: [],
  loading: false,
  submitting: false,
  error: null,

  clearError: () => set({ error: null }),

  fetchGigs: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.get("/gigs");
      set({ gigs: data });
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to load gigs marketplace";
      set({ error: message });
      throw err;
    } finally {
      set({ loading: false });
    }
  },

  fetchMyGigs: async () => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.get("/gigs/mine");
      set({ myGigs: data });
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to load your gigs";
      set({ error: message });
      return [];
    } finally {
      set({ loading: false });
    }
  },

  createGig: async (gigPayload) => {
    set({ submitting: true, error: null });
    try {
      const { data } = await api.post("/gigs", gigPayload);
      await get().fetchGigs();
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to create gig";
      set({ error: message });
      throw err;
    } finally {
      set({ submitting: false });
    }
  },

  applyForGig: async (gigId, { message }) => {
    set({ submitting: true, error: null });
    try {
      const { data } = await api.post(`/gigs/${gigId}/apply`, { message });
      await get().fetchGigs();
      return data;
    } catch (err) {
      const messageText = formatApiError(err.response?.data?.detail) || "Gig application failed";
      set({ error: messageText });
      throw err;
    } finally {
      set({ submitting: false });
    }
  },

  fetchGigApplicants: async (gigId) => {
    set({ loading: true, error: null });
    try {
      const { data } = await api.get(`/gigs/${gigId}/applicants`);
      set({ applicants: data });
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to load applicants";
      set({ error: message });
      return [];
    } finally {
      set({ loading: false });
    }
  },

  updateApplicationStatus: async (applicationId, status) => {
    set({ submitting: true, error: null });
    try {
      const { data } = await api.patch(`/gigs/applications/${applicationId}/status`, { status });
      return data;
    } catch (err) {
      const message = formatApiError(err.response?.data?.detail) || "Failed to update status";
      set({ error: message });
      throw err;
    } finally {
      set({ submitting: false });
    }
  },
}));
