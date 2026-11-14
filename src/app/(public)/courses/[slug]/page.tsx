import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ErrorState } from "@/components/page-states";
import { Markdown } from "@/components/markdown";
import { RatingStars } from "@/components/rating-stars";
import { CourseThumb, CurriculumList, LEVEL_LABELS, ReviewsList, formatDuration } from "@/features/catalog";
import { getCourse, getCurriculum, getReviews } from "@/features/catalog/server";
import type { CourseDetail } from "@/features/catalog";
import { ReviewForm } from "@/features/reviews";
import { env } from "@/lib/env";
import { JsonLd, breadcrumbLd } from "@/lib/seo/json-ld";
import { missingMetadata, pageMetadata } from "@/lib/seo/site";
import { paiseToRupeeDecimal } from "@/lib/money/format";
import { CourseCtaSlot } from "./course-cta-slot";

type Props = { params: Promise<{ slug: string }> };

const describe = (c: CourseDetail) => c.subtitle ?? c.description.replace(/\s+/g, " ").trim().slice(0, 160);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const course = await getCourse(slug);
  if (!course) return missingMetadata("Course not found");
  return pageMetadata({
    title: course.title,
    description: describe(course),
    path: `/courses/${course.slug}`,
    ...(course.thumbnailUrl ? { images: [course.thumbnailUrl] } : {}),
  });
}

/** `<` is escaped so no text in the course can close the script tag. The price is the API's own value, written as rupees. */
function jsonLd(course: CourseDetail): string {
  const data = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.title,
    description: describe(course),
    url: `${env.siteUrl}/courses/${course.slug}`,
    inLanguage: course.language,
    provider: { "@type": course.ownerType === "ORG" ? "Organization" : "Person", name: course.ownerName },
    offers: { "@type": "Offer", price: paiseToRupeeDecimal(course.pricePaise), priceCurrency: "INR", category: course.pricePaise === "0" ? "Free" : "Paid" },
    ...(course.ratingAvg !== null ? { aggregateRating: { "@type": "AggregateRating", ratingValue: course.ratingAvg, ratingCount: course.ratingCount } } : {}),
  };
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default async function CoursePage({ params }: Props) {
  const { slug } = await params;
  const course = await getCourse(slug);
  if (!course) notFound();
  // Curriculum and reviews are extras: if either fails, the page still sells the course.
  const [curriculum, reviews] = await Promise.all([
    getCurriculum(slug).then((value) => ({ value, error: null as unknown }), (error: unknown) => ({ value: null, error })),
    getReviews(slug).then((value) => ({ value, error: null as unknown }), (error: unknown) => ({ value: null, error })),
  ]);

  return (
    <article className="mx-auto w-full max-w-6xl px-4 py-6 pb-28 sm:px-6 lg:grid lg:grid-cols-[1fr_22rem] lg:gap-10 lg:py-10 lg:pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(course) }} />
      <JsonLd data={breadcrumbLd([{ name: "Home", path: "/" }, { name: "Courses", path: "/courses" }, { name: course.title, path: `/courses/${course.slug}` }])} />

      <div className="min-w-0 space-y-10">
        <header>
          <CourseThumb slug={course.slug} title={course.title} thumbnailUrl={course.thumbnailUrl} className="mb-5 aspect-video w-full rounded-xl lg:hidden" />
          <h1 className="font-display text-3xl leading-tight font-black tracking-tight text-balance sm:text-4xl">{course.title}</h1>
          {course.subtitle && <p className="mt-2 text-lg text-muted-foreground">{course.subtitle}</p>}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {course.ratingAvg !== null && <RatingStars value={course.ratingAvg} count={course.ratingCount} />}
            <span className="text-muted-foreground">
              {course.enrolmentCount.toLocaleString("en-IN")} {course.enrolmentCount === 1 ? "learner" : "learners"}
            </span>
            <span className="text-muted-foreground">{LEVEL_LABELS[course.level]}</span>
          </div>
          <p className="mt-3 text-sm">
            By <span className="font-semibold">{course.ownerName}</span>
          </p>
        </header>

        <section aria-labelledby="about-heading">
          <h2 id="about-heading" className="mb-3 font-display text-xl font-bold">
            About this course
          </h2>
          <Markdown source={course.description} headingStart={3} />
        </section>

        <section aria-labelledby="curriculum-heading">
          <h2 id="curriculum-heading" className="mb-3 font-display text-xl font-bold">
            Curriculum
          </h2>
          {curriculum.error !== null ? (
            <ErrorState error={curriculum.error} />
          ) : curriculum.value && curriculum.value.sections.length > 0 ? (
            <CurriculumList slug={course.slug} curriculum={curriculum.value} />
          ) : (
            <p className="text-sm text-muted-foreground">The lessons are not listed yet.</p>
          )}
        </section>

        <section aria-labelledby="reviews-heading">
          <h2 id="reviews-heading" className="mb-3 font-display text-xl font-bold">
            Reviews
          </h2>
          {reviews.error !== null ? (
            <ErrorState error={reviews.error} />
          ) : reviews.value ? (
            <ReviewsList slug={course.slug} initial={reviews.value} />
          ) : null}
          <ReviewForm slug={course.slug} />
        </section>
      </div>

      <aside className="lg:sticky lg:top-20 lg:self-start">
        <div className="hidden overflow-hidden rounded-xl border border-border lg:block">
          <CourseThumb slug={course.slug} title={course.title} thumbnailUrl={course.thumbnailUrl} className="aspect-video w-full" />
          <dl className="space-y-1 p-4 text-sm text-muted-foreground">
            <div className="flex justify-between gap-3">
              <dt>Level</dt>
              <dd className="text-foreground">{LEVEL_LABELS[course.level]}</dd>
            </div>
            {curriculum.value && (
              <>
                <div className="flex justify-between gap-3">
                  <dt>Lessons</dt>
                  <dd className="text-foreground">{curriculum.value.totals.lessons}</dd>
                </div>
                {curriculum.value.totals.durationSec > 0 && (
                  <div className="flex justify-between gap-3">
                    <dt>Length</dt>
                    <dd className="text-foreground">{formatDuration(curriculum.value.totals.durationSec)}</dd>
                  </div>
                )}
              </>
            )}
          </dl>
        </div>
        {/* One instance: a bar fixed to the bottom on phones, part of the side panel from 1024 px. Task 5 fills the slot. */}
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] lg:static lg:mt-4 lg:border-0 lg:bg-transparent lg:p-0">
          <CourseCtaSlot course={course} />
        </div>
      </aside>
    </article>
  );
}
