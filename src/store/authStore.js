import { create } from "zustand";
import { api, formatApiError, setAuthToken } from "../lib/api";

const TOKEN_STORAGE_KEY = "skiller_token";

const getStoredToken = () => {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_STORAGE_KEY);
};

export const useAuthStore = create((set, get) => ({
  user: null,
  token: getStoredToken(),
  loading: true,
  error: null,

  setUser: (user) => set({ user }),

  setToken: (token) => {
    set({ token });
    setAuthToken(token);

    if (typeof window === "undefined") return;

    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
    } else {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  },

  clearAuth: () => {
    set({ user: null, token: null, error: null });
    setAuthToken(null);

    if (typeof window !== "undefined") {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
    }
  },

  initialize: async () => {
    set({ loading: true, error: null });

    const token = getStoredToken();
    if (!token) {
      get().clearAuth();
      set({ loading: false });
      return null;
    }

    get().setToken(token);

    try {
      const { data } = await api.get("/auth/me");
      set({ user: data });
      return data;
    } catch (error) {
      get().clearAuth();
      return null;
    } finally {
      set({ loading: false });
    }
  },

  login: async (email, password) => {
    set({ loading: true, error: null });

    try {
      const { data } = await api.post("/auth/login", { email, password });
      get().setToken(data.token);
      set({ user: data.user });
      return data.user;
    } catch (error) {
      const message =
        formatApiError(error.response?.data?.detail) || "Login failed";
      set({ error: message });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  register: async (payload) => {
    set({ loading: true, error: null });

    try {
      const { data } = await api.post("/auth/register", payload);
      get().setToken(data.token);
      set({ user: data.user });
      return data.user;
    } catch (error) {
      const message =
        formatApiError(error.response?.data?.detail) || "Sign up failed";
      set({ error: message });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  logout: () => {
    get().clearAuth();
  },

  refresh: async () => {
    set({ loading: true, error: null });

    try {
      const { data } = await api.get("/auth/me");
      set({ user: data });
      return data;
    } catch (error) {
      const message =
        formatApiError(error.response?.data?.detail) ||
        "Unable to refresh session";
      set({ error: message });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  requestPasswordReset: async (email) => {
    set({ loading: true, error: null });

    try {
      return await api.post("/auth/forgot-password", { email });
    } catch (error) {
      const message =
        formatApiError(error.response?.data?.detail) ||
        "Failed to send reset link";
      set({ error: message });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  resetPassword: async ({ token, password }) => {
    set({ loading: true, error: null });

    try {
      return await api.post("/auth/reset-password", { token, password });
    } catch (error) {
      const message =
        formatApiError(error.response?.data?.detail) ||
        "Failed to reset password";
      set({ error: message });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  verifyEmail: async (token) => {
    set({ loading: true, error: null });

    try {
      return await api.post("/auth/verify-email", { token });
    } catch (error) {
      const message =
        formatApiError(error.response?.data?.detail) ||
        "Failed to verify email";
      set({ error: message });
      throw error;
    } finally {
      set({ loading: false });
    }
  },
}));
