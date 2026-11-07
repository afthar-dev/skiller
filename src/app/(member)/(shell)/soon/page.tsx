import type { Metadata } from "next";
import Link from "next/link";
import { Empty } from "@/components/page-states";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Arriving soon",
  robots: { index: false, follow: false },
};

const NAMES: Record<string, string> = {
  courses: "Courses",
  reels: "Reels",
  messages: "Messages",
  studio: "Studio",
  admin: "Admin",
};

export default async function SoonPage({ searchParams }: { searchParams: Promise<{ feature?: string | string[] }> }) {
  const { feature } = await searchParams;
  const key = typeof feature === "string" ? feature : "";
  const name = NAMES[key];
  return (
    <div className="rounded-xl border border-border">
      <Empty
        title={name ? `${name} arrives soon` : "This arrives soon"}
        hint="We are still building this part of Skiller. Your profile is ready now."
        action={
          <Button asChild variant="outline">
            <Link href="/home">Back to Home</Link>
          </Button>
        }
      />
    </div>
  );
}
