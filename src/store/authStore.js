import { create } from "zustand";
import {
  api,
  formatApiError,
  setAuthToken,
  setUnauthorizedHandler,
  SKIP_AUTH_CHECK,
} from "../lib/api";
import { useWalletStore } from "./walletStore";
import { useAdminStore } from "./adminStore";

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

  // Finishes any sign-in step that hands back a session. Every success path
  // (admin login, login OTP, registration OTP) goes through here so a
  // response without a token can never be mistaken for a signed-in user.
  startSession: (data) => {
    if (!data?.token || !data?.user) {
      throw new Error("The server didn't return a session. Please try again.");
    }
    get().setToken(data.token);
    set({ user: data.user });
    return data.user;
  },

  /**
   * Login step 1.
   *
   * Admins get a session straight away. Students and creators get
   * {otp_required: true, user_id, email} and no token; they finish with
   * verifyLoginOtp. Returns either {user} or {otp: {userId, email}}.
   */
  login: async (email, password) => {
    // Not the global loading flag: AppRoutes swaps the whole tree for a
    // spinner while it's set, which would unmount the page and lose the
    // OTP step. The pages track their own pending state.
    set({ error: null });

    try {
      const { data } = await api.post("/auth/login", { email, password });
      if (data?.otp_required) {
        return { otp: { userId: data.user_id, email: data.email || email } };
      }
      return { user: get().startSession(data) };
    } catch (error) {
      const message =
        formatApiError(error.response?.data?.detail) || "Login failed";
      set({ error: message });
      throw error;
    }
  },

  /** Same shape as login: the backend emails a code before any session. */
  register: async (payload) => {
    // Not the global loading flag: AppRoutes swaps the whole tree for a
    // spinner while it's set, which would unmount the page and lose the
    // OTP step. The pages track their own pending state.
    set({ error: null });

    try {
      const { data } = await api.post("/auth/register", payload);
      if (data?.otp_required) {
        return {
          otp: { userId: data.user_id, email: data.email || payload.email },
        };
      }
      return { user: get().startSession(data) };
    } catch (error) {
      const message =
        formatApiError(error.response?.data?.detail) || "Sign up failed";
      set({ error: message });
      throw error;
    }
  },

  verifyLoginOtp: async (userId, otp) => {
    const { data } = await api.post("/auth/verify-login-otp", {
      user_id: userId,
      otp: otp.trim(),
    });
    return get().startSession(data);
  },

  resendLoginOtp: (email) => api.post("/auth/resend-login-otp", { email }),

  verifyRegistrationOtp: async (userId, otp) => {
    const { data } = await api.post("/auth/verify-registration-otp", {
      user_id: userId,
      otp: otp.trim(),
    });
    return get().startSession(data);
  },

  resendRegistrationOtp: (email) =>
    api.post("/auth/resend-registration-otp", { email }),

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

// Wallet and admin data belong to whoever was signed in when it loaded: a
// balance, payout details, or every creator's bank account. Drop it the moment
// the signed-in user changes (logout, expiry, or another account) so the next
// person on this tab never sees it, even for the instant before a refetch.
useAuthStore.subscribe((state, prev) => {
  if (state.user?.id === prev.user?.id) return;
  useWalletStore.getState().reset();
  useAdminStore.getState().reset();
});

// A 401 can mean either "your session is gone" or "this account may not call
// that endpoint". Only /auth/me can tell them apart, so revalidate once and sign
// out only when the token itself is rejected. In-flight checks are shared so a
// burst of 401s triggers a single probe.
let sessionCheck = null;

setUnauthorizedHandler(() => {
  const state = useAuthStore.getState();
  if (!state.token && !state.user) return;
  if (sessionCheck) return;

  sessionCheck = api
    .get("/auth/me", { [SKIP_AUTH_CHECK]: true })
    .then(({ data }) => {
      // Session is fine; the 401 was scoped to that one endpoint.
      useAuthStore.setState({ user: data });
    })
    .catch((error) => {
      if (error.response?.status === 401) {
        useAuthStore.getState().clearAuth();
      }
    })
    .finally(() => {
      sessionCheck = null;
    });
});
