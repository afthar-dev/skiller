import type { Metadata } from "next";
import { SuccessView } from "@/features/checkout";

export const metadata: Metadata = { title: "Payment received", robots: { index: false } };

const SLUG = /^[a-z0-9][a-z0-9-]{0,99}$/i;
const ID = /^[0-9a-f-]{8,64}$/i;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export default async function CheckoutSuccessPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const course = one(params.course);
  const order = one(params.order);
  return <SuccessView courseSlug={course && SLUG.test(course) ? course : null} orderId={order && ID.test(order) ? order : null} />;
}
