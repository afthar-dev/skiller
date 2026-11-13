"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Schemas = components["schemas"];
export type Campaign = Schemas["Campaign"];
export type CampaignDetail = Schemas["CampaignDetail"];
export type CampaignPreview = Schemas["CampaignPreview"];
export type Segment = NonNullable<Schemas["Campaign"]["segment"]>;
export type CampaignFields = { name: string; subject: string; bodyMarkdown: string; segment: Segment };

export const CAMPAIGN_STATUSES = ["DRAFT", "SCHEDULED", "SENDING", "PAUSED", "SENT", "CANCELLED"] as const;

export const campaignKeys = { all: ["admin", "campaigns"] as const };

export function useCampaigns(status: string, cursor: string) {
  return useQuery({
    queryKey: [...campaignKeys.all, "list", status, cursor],
    queryFn: async () => unwrap(await api.GET("/v1/admin/campaigns", { params: { query: { ...(status ? { status } : {}), ...(cursor ? { cursor } : {}) } as never } })),
  });
}

export function useCampaign(id: string) {
  return useQuery({
    queryKey: [...campaignKeys.all, "detail", id],
    queryFn: async () => unwrap(await api.GET("/v1/admin/campaigns/{id}", { params: { path: { id } } })),
  });
}

export function useCreateCampaign() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: CampaignFields) => unwrap(await api.POST("/v1/admin/campaigns", { body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campaignKeys.all }),
  });
}

export function useUpdateCampaign(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (body: Partial<CampaignFields>) => unwrap(await api.PATCH("/v1/admin/campaigns/{id}", { params: { path: { id } }, body })),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: campaignKeys.all }),
  });
}

export type CampaignAction = "approve" | "send" | "pause" | "resume" | "cancel";

/**
 * Approve, send, pause, resume or cancel. Whatever happens, the campaign is read again, so the buttons follow the API's state and not what
 * the page last believed.
 */
export function useCampaignAction(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ action, scheduledAt }: { action: CampaignAction; scheduledAt?: string }) => {
      const path = { id };
      switch (action) {
        case "approve":
          return unwrap(await api.POST("/v1/admin/campaigns/{id}/approve", { params: { path } }));
        case "send":
          return unwrap(await api.POST("/v1/admin/campaigns/{id}/send", { params: { path }, body: scheduledAt ? { scheduledAt } : {} }));
        case "pause":
          return unwrap(await api.POST("/v1/admin/campaigns/{id}/pause", { params: { path } }));
        case "resume":
          return unwrap(await api.POST("/v1/admin/campaigns/{id}/resume", { params: { path } }));
        case "cancel":
          return unwrap(await api.POST("/v1/admin/campaigns/{id}/cancel", { params: { path } }));
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: campaignKeys.all }),
  });
}

export function usePreview(id: string) {
  return useMutation({ mutationFn: async () => unwrap(await api.POST("/v1/admin/campaigns/{id}/preview", { params: { path: { id } } })) });
}

export function useTestSend(id: string) {
  return useMutation({ mutationFn: async () => unwrap(await api.POST("/v1/admin/campaigns/{id}/test-send", { params: { path: { id } } })) });
}
