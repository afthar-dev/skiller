import type { Metadata } from "next";
import { CouponManager } from "@/features/coupons";

export const metadata: Metadata = { title: "Coupons" };

export default function StudioCouponsPage() {
  return <CouponManager />;
}
