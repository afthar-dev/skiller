import type { Metadata } from "next";
import { CouponsList } from "@/features/admin-money";

export const metadata: Metadata = { title: "Coupons" };

export default function AdminCouponsListPage() {
  return <CouponsList />;
}
