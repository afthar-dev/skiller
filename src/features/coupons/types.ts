import type { paths } from "@/lib/api";

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

export type CouponPage = Json<paths["/v1/coupons/mine"]["get"]["responses"][200]>;
export type Coupon = CouponPage["items"][number];
export type NewCoupon = paths["/v1/coupons/mine"]["post"]["requestBody"]["content"]["application/json"];
