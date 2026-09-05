import axios from "axios";

const rawUrl = import.meta.env.VITE_API_URL || "";
const BACKEND_URL = rawUrl.replace(/\/$/, "");
export const API = BACKEND_URL ? `${BACKEND_URL}/api` : "/api";

export const api = axios.create({ baseURL: API });

let authToken = null;

export function setAuthToken(token) {
  authToken = token;
}

// The auth store registers here to decide what a 401 means. Injected rather
// than imported to keep api.js free of a store dependency.
let onUnauthorized = null;

export function setUnauthorizedHandler(handler) {
  onUnauthorized = handler;
}

// Marks the session-revalidation request so its own 401 cannot re-enter the
// handler below and start an infinite check loop.
export const SKIP_AUTH_CHECK = "x-skiller-skip-auth-check";

api.interceptors.request.use((config) => {
  const token = authToken || localStorage.getItem("skiller_token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      error.response &&
      error.response.status === 401 &&
      !error.config?.[SKIP_AUTH_CHECK]
    ) {
      // This used to delete the stored token outright. The backend also answers
      // 401 for endpoints the current role may not touch, so a single such call
      // (a student hitting a creator-only route) silently destroyed a perfectly
      // valid session and every later request went out unauthenticated. Hand the
      // 401 to the auth store, which revalidates before deciding to sign out.
      onUnauthorized?.();
    }
    return Promise.reject(error);
  }
);

export function formatApiError(detail) {
  if (detail == null) return "Something went wrong. Please try again.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail
      .map((e) => (e && typeof e.msg === "string" ? e.msg : JSON.stringify(e)))
      .filter(Boolean)
      .join(" ");
  if (detail && typeof detail.msg === "string") return detail.msg;
  return String(detail);
}
