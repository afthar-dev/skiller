import type { ReactNode } from "react";
import { Empty } from "@/components/page-states";
import { formatMonth, safeHref } from "./format";
import type { PublicProfile } from "./types";

type Sections = Pick<PublicProfile, "about" | "experience" | "education" | "skills" | "portfolio">;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`profile-${title.toLowerCase()}`} className="border-t border-border py-5">
      <h2 id={`profile-${title.toLowerCase()}`} className="font-display text-lg font-bold">
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** About, experience, education, skills and portfolio. Course, reel and gig tabs arrive with their phases. */
export function ProfileSections({ profile }: { profile: Sections }) {
  const { about, experience, education, skills, portfolio } = profile;
  if (!about && !experience.length && !education.length && !skills.length && !portfolio.length) {
    return (
      <div className="border-t border-border">
        <Empty title="Nothing here yet" hint="This member has not added details to their profile." />
      </div>
    );
  }
  return (
    <div className="px-4 pt-6 sm:px-0">
      {about && (
        <Section title="About">
          <p className="whitespace-pre-line break-words">{about}</p>
        </Section>
      )}
      {experience.length > 0 && (
        <Section title="Experience">
          <ul className="flex flex-col gap-4">
            {experience.map((e) => (
              <li key={e.id}>
                <h3 className="font-semibold">{e.title}</h3>
                <p className="text-sm">{e.company}</p>
                <p className="text-sm text-muted-foreground">
                  {formatMonth(e.startDate)} to {e.endDate ? formatMonth(e.endDate) : "present"}
                </p>
                {e.description && <p className="mt-1 text-sm whitespace-pre-line break-words">{e.description}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {education.length > 0 && (
        <Section title="Education">
          <ul className="flex flex-col gap-4">
            {education.map((e) => {
              const detail = [e.degree, e.field].filter(Boolean).join(", ");
              const years = [e.startYear, e.endYear].filter(Boolean).join(" to ");
              return (
                <li key={e.id}>
                  <h3 className="font-semibold">{e.school}</h3>
                  {detail && <p className="text-sm">{detail}</p>}
                  {years && <p className="text-sm text-muted-foreground">{years}</p>}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {skills.length > 0 && (
        <Section title="Skills">
          <ul className="flex flex-wrap gap-2">
            {skills.map((s) => (
              <li key={s} className="rounded-full border border-border px-3 py-1 text-sm">
                {s}
              </li>
            ))}
          </ul>
        </Section>
      )}
      {portfolio.length > 0 && (
        <Section title="Portfolio">
          <ul className="flex flex-col gap-4">
            {portfolio.map((p) => {
              const href = safeHref(p.url);
              return (
                <li key={p.id}>
                  <h3 className="font-semibold">
                    {href ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer nofollow ugc"
                        className="rounded-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/60"
                      >
                        {p.title}
                      </a>
                    ) : (
                      p.title
                    )}
                  </h3>
                  {p.description && <p className="text-sm whitespace-pre-line break-words">{p.description}</p>}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
    </div>
  );
}
