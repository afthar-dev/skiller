"use client";

import { useEffect } from "react";
import { api } from "@/lib/api";

declare global {
  interface Window {
    /** End-to-end only. Present just in builds made with NEXT_PUBLIC_E2E_HOOKS=1; ordinary builds never set it. */
    __skillerE2e?: { protectedAction: () => Promise<{ status: number }> };
  }
}

/**
 * Lets the browser tests call a route that needs step-up through the app's own api client, so the real
 * dialog appears. Admin screens arrive in a later phase, so there is no page that does this yet.
 * Renders nothing and registers nothing unless the build was made with NEXT_PUBLIC_E2E_HOOKS=1.
 */
export function E2eHook() {
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_E2E_HOOKS !== "1") return;
    window.__skillerE2e = {
      // PUT /v1/admin/settings needs step-up; writing the default value back changes nothing.
      protectedAction: async () => {
        const { response } = await api.PUT("/v1/admin/settings", { body: { key: "hold_days", value: 7 } });
        return { status: response.status };
      },
    };
    return () => {
      delete window.__skillerE2e;
    };
  }, []);
  return null;
}
