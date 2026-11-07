import { z } from "zod";

// These mirror the API limits. The API stays the authority; this only catches mistakes before a round trip.

const text = (label: string, max: number) => z.string().trim().max(max, `${label} can be at most ${max} characters`);
const required = (label: string, max: number) => z.string().trim().min(1, `Enter ${label}`).max(max, `At most ${max} characters`);

const httpUrl = z
  .string()
  .trim()
  .max(500, "At most 500 characters")
  .refine((value) => value === "" || /^https?:\/\/\S+$/i.test(value), "Enter a link starting with http:// or https://");

const date = z.iso.date("Enter a valid date");
const optionalDate = z.union([z.literal(""), date]);
const year = z
  .string()
  .trim()
  .refine((value) => value === "" || (/^\d{4}$/.test(value) && Number(value) >= 1900 && Number(value) <= 2100), "Enter a year from 1900 to 2100");

export const basicsSchema = z.object({
  displayName: required("your name", 80),
  headline: text("Headline", 120),
  about: text("About", 5000),
  location: text("Location", 80),
});
export type BasicsValues = z.input<typeof basicsSchema>;

const experienceRow = z
  .object({
    title: required("a title", 120),
    company: required("a company", 120),
    startDate: date,
    endDate: optionalDate,
    description: text("Description", 2000),
  })
  .refine((row) => row.endDate === "" || row.endDate >= row.startDate, {
    path: ["endDate"],
    message: "End date can't be before the start date",
  });

const educationRow = z.object({
  school: required("a school", 120),
  degree: text("Degree", 120),
  field: text("Field", 120),
  startYear: year,
  endYear: year,
});

const portfolioRow = z.object({
  title: required("a title", 120),
  url: httpUrl,
  description: text("Description", 2000),
});

export const experienceListSchema = z.object({ items: z.array(experienceRow).max(30, "Up to 30 entries") });
export const educationListSchema = z.object({ items: z.array(educationRow).max(30, "Up to 30 entries") });
export const portfolioListSchema = z.object({ items: z.array(portfolioRow).max(30, "Up to 30 projects") });
export const skillsSchema = z.object({
  items: z.array(z.string().trim().min(1, "Enter a skill").max(40, "At most 40 characters")).max(50, "Up to 50 skills"),
});

export type ExperienceRow = z.input<typeof experienceRow>;
export type EducationRow = z.input<typeof educationRow>;
export type PortfolioRow = z.input<typeof portfolioRow>;

/** Form text to the API: blank means "not set". */
export const orNull = (value: string): string | null => {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
};
