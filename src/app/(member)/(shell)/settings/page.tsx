import Link from "next/link";
import { SETTINGS_LINKS } from "@/features/settings";

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-4">
      <h1 className="font-display text-2xl font-bold">Settings</h1>
      <ul className="divide-y divide-border rounded-lg border border-border">
        {SETTINGS_LINKS.filter((l) => l.href !== "/settings").map((l) => (
          <li key={l.href}>
            <Link href={l.href} className="flex min-h-16 flex-col justify-center px-4 py-3 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/60">
              <span className="font-semibold">{l.label}</span>
              <span className="text-sm text-muted-foreground">{l.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
