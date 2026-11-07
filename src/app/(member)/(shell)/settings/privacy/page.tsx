import type { Metadata } from "next";
import { BlockedList, MutedList } from "@/features/settings";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <div className="flex flex-col gap-8">
      <h1 className="font-display text-2xl font-bold">Privacy</h1>
      <section aria-labelledby="blocked-heading" className="flex flex-col gap-3">
        <h2 id="blocked-heading" className="font-display text-lg font-bold">
          Blocked members
        </h2>
        <BlockedList />
      </section>
      <section aria-labelledby="muted-heading" className="flex flex-col gap-3">
        <h2 id="muted-heading" className="font-display text-lg font-bold">
          Muted creators
        </h2>
        <MutedList />
      </section>
    </div>
  );
}
