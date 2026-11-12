import type { paths } from "@/lib/api";

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type PlanList = Json<paths["/v1/plans"]["get"]["responses"][200]>;
export type Plan = PlanList["items"][number];
export type PlanVersion = Plan["versions"][number];
export type MySubscription = Json<paths["/v1/subscriptions/me"]["get"]["responses"][200]>;
export type SubscriptionCheckout = Json<paths["/v1/subscriptions/checkout"]["post"]["responses"][201]>;
export type SubscriptionChange = Json<paths["/v1/subscriptions/{id}/change"]["post"]["responses"][200]>;
