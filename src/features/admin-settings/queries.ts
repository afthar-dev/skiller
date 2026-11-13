"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components, paths } from "@/lib/api";

export type Setting = components["schemas"]["Setting"];
export type Flag = components["schemas"]["FeatureFlag"];
export type FlagRules = NonNullable<Flag["rules"]>;
type SettingBody = paths["/v1/admin/settings"]["put"]["requestBody"]["content"]["application/json"];
export type SettingValue = Setting["value"];

export const settingKeys = { settings: ["admin", "settings"] as const, flags: ["admin", "flags"] as const };

export function useSettings() {
  return useQuery({ queryKey: settingKeys.settings, queryFn: async () => unwrap(await api.GET("/v1/admin/settings")) });
}

export function useSaveSetting() {
  const queryClient = useQueryClient();
  return useMutation({
    // The API validates the key and value; a key it does not know is refused there.
    mutationFn: async ({ key, value }: { key: string; value: SettingValue }) => unwrap(await api.PUT("/v1/admin/settings", { body: { key, value } as SettingBody })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: settingKeys.settings }),
  });
}

export function useFlags() {
  return useQuery({ queryKey: settingKeys.flags, queryFn: async () => unwrap(await api.GET("/v1/admin/flags")) });
}

/** Saves a whole flag: its state and its complete rules (null for none). The API replaces the rules as sent. */
export function useSaveFlag() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (flag: { key: string; enabled: boolean; rules: FlagRules | null }) => unwrap(await api.PUT("/v1/admin/flags", { body: flag })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: settingKeys.flags }),
  });
}
