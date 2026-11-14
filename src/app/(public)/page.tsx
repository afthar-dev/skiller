import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JsonLd } from "@/lib/seo/json-ld";
import { SITE_DESCRIPTION, SITE_NAME, absoluteUrl, pageMetadata } from "@/lib/seo/site";

export const metadata: Metadata = pageMetadata({
  title: "Skiller: learn it, sell it, be known for it",
  absoluteTitle: true,
  description:
    "Learn practical skills, turn what you know into courses and gigs people pay for, and keep a professional profile that shows the proof.",
  path: "/",
});

const organizationLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: SITE_NAME,
  url: absoluteUrl("/"),
  logo: absoluteUrl("/logo.svg"),
  description: SITE_DESCRIPTION,
};

const rows = [
  {
    word: "Learn",
    heading: "Short lessons you can finish on a phone.",
    body: "Pick up a skill in the gaps of your day. Follow a course at your own pace, check yourself with quizzes and collect certificates that go straight onto your profile.",
  },
  {
    word: "Sell",
    heading: "Turn what you know into income.",
    body: "Publish a course or offer a service from one studio. Set your price, get paid out to your bank or UPI, and keep clear records of every sale.",
  },
  {
    word: "Show",
    heading: "A profile that carries the proof.",
    body: "Experience, education, skills and portfolio on one public page at your own handle. Send a single link instead of a CV.",
  },
] as const;

const sheetSkills = ["After Effects", "Storyboarding", "Brand systems", "Figma"];

function ProfileSheet() {
  return (
    <figure
      className="relative mx-auto w-full max-w-sm animate-in fade-in slide-in-from-bottom-4 duration-700 motion-reduce:animate-none lg:mx-0 lg:ml-auto"
      aria-label="Example Skiller profile"
    >
      <div aria-hidden className="absolute inset-0 translate-x-3 translate-y-3 rounded-2xl bg-primary" />
      <div className="relative rounded-2xl border border-foreground bg-background p-5 shadow-[0_18px_40px_-24px_rgb(0_0_0/0.45)]">
        <div className="flex items-center gap-3">
          <div
            aria-hidden
            className="grid size-14 place-items-center rounded-full bg-foreground font-display text-lg font-black text-background"
          >
            AR
          </div>
          <div className="min-w-0">
            <p className="truncate font-display text-lg font-extrabold leading-tight">Asha Rao</p>
            <p className="truncate text-sm text-muted-foreground">Motion designer in Pune</p>
            <p className="text-sm font-medium">skiller.app/u/asharao</p>
          </div>
        </div>

        <hr className="my-4 border-border" />

        <p className="text-xs font-semibold text-muted-foreground">Skills</p>
        <ul className="mt-2 flex flex-wrap gap-1.5">
          {sheetSkills.map((s) => (
            <li key={s} className="rounded-full border border-border px-2.5 py-1 text-xs font-medium">
              {s}
            </li>
          ))}
        </ul>

        <p className="mt-4 text-xs font-semibold text-muted-foreground">Learning now</p>
        <div className="mt-1.5">
          <div className="flex items-baseline justify-between text-sm font-medium">
            <span>Pricing your creative work</span>
            <span className="tabular-nums">64%</span>
          </div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <div className="h-full w-[64%] rounded-full bg-foreground" />
          </div>
        </div>

        <p className="mt-4 text-xs font-semibold text-muted-foreground">Selling</p>
        <div className="mt-1.5 flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2.5 text-sm">
          <span className="font-medium">Logo animation sprint</span>
          <span className="shrink-0 font-bold text-link">Open for orders</span>
        </div>
      </div>
      <figcaption className="mt-5 text-center text-xs text-muted-foreground lg:text-right">
        An example profile
      </figcaption>
    </figure>
  );
}

export default function LandingPage() {
  return (
    <>
      <JsonLd data={organizationLd} />
      <section className="mx-auto grid w-full max-w-6xl gap-12 px-4 pt-10 pb-16 sm:px-6 lg:grid-cols-[1.15fr_0.85fr] lg:items-center lg:gap-16 lg:pt-20 lg:pb-24">
        <div>
          <h1 className="font-display text-[2.75rem] leading-[1.02] font-black tracking-[-0.02em] text-balance sm:text-6xl lg:text-[5rem]">
            Learn it.
            <br />
            <span className="text-link">Sell it.</span>
            <br />
            Be known for it.
          </h1>
          <p className="mt-6 max-w-[34ch] text-lg text-muted-foreground sm:text-xl">
            Skiller is where you pick up a skill, turn it into courses and gigs people pay for, and build a profile that
            shows the proof.
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:items-center">
            <Button asChild size="lg" className="h-12 px-6 text-base">
              <Link href="/sign-in">
                Start with your email <ArrowRight aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 px-6 text-base">
              <Link href="/courses">Browse courses</Link>
            </Button>
            <Button asChild size="lg" variant="ghost" className="h-12 px-6 text-base">
              <a href="#how">See how it works</a>
            </Button>
          </div>
          <p className="mt-4 text-sm text-muted-foreground">No password. We email you a 6-digit code.</p>
        </div>
        <ProfileSheet />
      </section>

      <section id="how" aria-labelledby="how-heading" className="border-y border-border bg-muted/50">
        <div className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <h2 id="how-heading" className="max-w-xl font-display text-3xl font-extrabold tracking-tight text-balance sm:text-4xl">
            One account for the whole journey from student to professional.
          </h2>
          <div className="mt-10 divide-y divide-border border-y border-border">
            {rows.map((row) => (
              <div key={row.word} className="grid gap-3 py-8 lg:grid-cols-[1fr_1.4fr] lg:gap-12 lg:py-10">
                <p className="font-display text-5xl font-black tracking-tight sm:text-6xl">
                  {row.word}
                  <span className="text-link">.</span>
                </p>
                <div className="max-w-xl">
                  <h3 className="font-display text-xl font-bold">{row.heading}</h3>
                  <p className="mt-2 text-muted-foreground">{row.body}</p>
                </div>
              </div>
            ))}
          </div>
          <p className="mt-6 text-sm text-muted-foreground">
            Profiles and courses are live now. <Link href="/courses" className="rounded-sm text-link underline underline-offset-4">Browse the catalog</Link>. Reels and gigs are rolling out next.
          </p>
        </div>
      </section>

      <section className="bg-foreground text-background">
        <div className="mx-auto flex w-full max-w-6xl flex-col items-start gap-6 px-4 py-16 sm:px-6 lg:flex-row lg:items-center lg:justify-between lg:py-20">
          <div>
            <h2 className="font-display text-3xl font-extrabold tracking-tight text-balance sm:text-5xl">
              Your handle is waiting.
            </h2>
            <p className="mt-3 max-w-md text-background/80">
              Claim your page on Skiller and start building the profile people will find.
            </p>
          </div>
          <Button asChild size="lg" className="h-12 px-6 text-base">
            <Link href="/sign-in">
              Create your profile <ArrowRight aria-hidden />
            </Link>
          </Button>
        </div>
      </section>
    </>
  );
}
