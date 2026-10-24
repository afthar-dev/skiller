import { api, formatApiError } from "./api";
import { BETA_OPEN } from "../config/beta";

// Course creation is the only action the backend gates on a creator
// subscription (403 "Active creator subscription required"). During the open
// beta there is no subscription screen, so the platform's own free trial is
// started for the creator instead of leaving them stuck on that error.
export const needsSubscription = (err) =>
  err?.response?.status === 403 &&
  /subscription/i.test(String(err.response?.data?.detail || ""));

// What to show for a failed course save. In the beta the backend's own wording
// ("Active creator subscription required") points at a screen that is hidden.
export const courseErrorMessage = (err, fallback) =>
  BETA_OPEN && needsSubscription(err)
    ? "Your free beta access couldn't be activated or has ended. Please contact support."
    : formatApiError(err?.response?.data?.detail) || fallback;

// The backend sends naive UTC timestamps (no "Z"); parse them as UTC.
const toTime = (value) => {
  if (!value) return 0;
  const text = String(value);
  return new Date(/(z|[+-]\d\d:?\d\d)$/i.test(text) ? text : `${text}Z`).getTime();
};

// Starts (or fetches) the free trial for this creator. Resolves true only if
// the returned subscription is currently usable; an already-used trial comes
// back as-is, so an expired one resolves false rather than looping.
export async function startFreeTrial(user) {
  const { data } = await api.post("/subscriptions/start-trial", {
    user_id: user.id,
    user_type: "creator",
  });
  return (
    ["trial", "active"].includes(data?.status) && toTime(data?.expires_at) > Date.now()
  );
}
