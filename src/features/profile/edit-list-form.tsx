"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useFieldArray, useForm, type FieldErrors } from "react-hook-form";
import type { z } from "zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { friendlyMessage } from "@/lib/api";
import { useReplaceSection } from "./queries";
import { educationListSchema, experienceListSchema, orNull, portfolioListSchema, skillsSchema } from "./schemas";
import type { PublicProfile, SectionBody } from "./types";

type Row = Record<string, string>;
type Kind = "text" | "date" | "year" | "url" | "textarea";
type FieldDef = { name: string; label: string; kind: Kind; hint?: string; max: number };

type ListSection = "experience" | "education" | "portfolio";

type Config = {
  schema: z.ZodType;
  noun: string;
  fields: FieldDef[];
  blank: Row;
  limit: number;
  fromProfile(profile: PublicProfile): Row[];
  toBody(rows: Row[]): unknown;
};

const year = (value: string) => (value.trim() === "" ? null : Number(value));

const CONFIG: Record<ListSection, Config> = {
  experience: {
    schema: experienceListSchema,
    noun: "role",
    limit: 30,
    fields: [
      { name: "title", label: "Title", kind: "text", max: 120 },
      { name: "company", label: "Company", kind: "text", max: 120 },
      { name: "startDate", label: "Start date", kind: "date", max: 10 },
      { name: "endDate", label: "End date", kind: "date", hint: "Leave empty for a current role.", max: 10 },
      { name: "description", label: "Description", kind: "textarea", max: 2000 },
    ],
    blank: { title: "", company: "", startDate: "", endDate: "", description: "" },
    fromProfile: (p) =>
      p.experience.map((e) => ({ title: e.title, company: e.company, startDate: e.startDate, endDate: e.endDate ?? "", description: e.description ?? "" })),
    toBody: (rows) => ({
      items: rows.map((r) => ({
        title: r.title.trim(),
        company: r.company.trim(),
        startDate: r.startDate,
        endDate: orNull(r.endDate),
        description: orNull(r.description),
      })),
    }),
  },
  education: {
    schema: educationListSchema,
    noun: "school",
    limit: 30,
    fields: [
      { name: "school", label: "School", kind: "text", max: 120 },
      { name: "degree", label: "Degree", kind: "text", max: 120 },
      { name: "field", label: "Field of study", kind: "text", max: 120 },
      { name: "startYear", label: "Start year", kind: "year", max: 4 },
      { name: "endYear", label: "End year", kind: "year", max: 4 },
    ],
    blank: { school: "", degree: "", field: "", startYear: "", endYear: "" },
    fromProfile: (p) =>
      p.education.map((e) => ({
        school: e.school,
        degree: e.degree ?? "",
        field: e.field ?? "",
        startYear: e.startYear?.toString() ?? "",
        endYear: e.endYear?.toString() ?? "",
      })),
    toBody: (rows) => ({
      items: rows.map((r) => ({
        school: r.school.trim(),
        degree: orNull(r.degree),
        field: orNull(r.field),
        startYear: year(r.startYear),
        endYear: year(r.endYear),
      })),
    }),
  },
  portfolio: {
    schema: portfolioListSchema,
    noun: "project",
    limit: 30,
    fields: [
      { name: "title", label: "Title", kind: "text", max: 120 },
      { name: "url", label: "Link", kind: "url", hint: "Starts with https://", max: 500 },
      { name: "description", label: "Description", kind: "textarea", max: 2000 },
    ],
    blank: { title: "", url: "", description: "" },
    fromProfile: (p) => p.portfolio.map((x) => ({ title: x.title, url: x.url ?? "", description: x.description ?? "" })),
    toBody: (rows) => ({ items: rows.map((r) => ({ title: r.title.trim(), url: orNull(r.url), description: orNull(r.description) })) }),
  },
};

function SaveBar({ saving, saved, error }: { saving: boolean; saved: boolean; error: string | null }) {
  return (
    <div className="flex flex-col gap-2">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {saved && (
        <p role="status" className="text-sm">
          Saved
        </p>
      )}
      <Button type="submit" size="lg" className="h-12" disabled={saving}>
        {saving ? "Saving" : "Save"}
      </Button>
    </div>
  );
}

function errorAt(errors: FieldErrors, index: number, name: string): string | undefined {
  const items = errors.items as Record<number, Record<string, { message?: string }>> | undefined;
  return items?.[index]?.[name]?.message;
}

function ListEditor({ section, profile }: { section: ListSection; profile: PublicProfile }) {
  const config = CONFIG[section];
  const save = useReplaceSection(section);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const form = useForm<{ items: Row[] }>({
    resolver: zodResolver(config.schema as never),
    defaultValues: { items: config.fromProfile(profile) },
  });
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "items" });

  async function onSubmit(values: { items: Row[] }) {
    setFormError(null);
    setSaved(false);
    try {
      await save.mutateAsync(config.toBody(values.items) as SectionBody[typeof section]);
      setSaved(true);
    } catch (e) {
      setFormError(friendlyMessage(e));
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5" onChange={() => setSaved(false)}>
      {fields.length === 0 && <p className="text-sm text-muted-foreground">Nothing added yet. Saving now keeps this list empty.</p>}
      {fields.map((item, index) => (
        <fieldset key={item.id} className="flex flex-col gap-3 rounded-lg border border-border p-4">
          <legend className="px-1 text-sm font-semibold">
            {config.noun[0].toUpperCase() + config.noun.slice(1)} {index + 1}
          </legend>
          {config.fields.map((def) => {
            const id = `${section}-${index}-${def.name}`;
            const message = errorAt(form.formState.errors, index, def.name);
            const describedBy = [def.hint ? `${id}-hint` : null, message ? `${id}-error` : null].filter(Boolean).join(" ") || undefined;
            const shared = {
              id,
              "aria-invalid": message ? true : undefined,
              "aria-describedby": describedBy,
              ...form.register(`items.${index}.${def.name}` as `items.${number}.${string}`),
            };
            return (
              <div key={def.name} className="flex flex-col gap-1.5">
                <Label htmlFor={id}>{def.label}</Label>
                {def.kind === "textarea" ? (
                  <Textarea {...shared} maxLength={def.max} rows={3} />
                ) : (
                  <Input
                    {...shared}
                    type={def.kind === "date" ? "date" : def.kind === "url" ? "url" : "text"}
                    inputMode={def.kind === "year" ? "numeric" : undefined}
                    maxLength={def.kind === "date" ? undefined : def.max}
                    autoCapitalize={def.kind === "url" ? "none" : undefined}
                    className="h-12 text-base"
                  />
                )}
                {def.hint && (
                  <p id={`${id}-hint`} className="text-sm text-muted-foreground">
                    {def.hint}
                  </p>
                )}
                {message && (
                  <p id={`${id}-error`} className="text-sm text-destructive">
                    {message}
                  </p>
                )}
              </div>
            );
          })}
          <Button type="button" variant="ghost" className="h-11 self-start text-destructive" onClick={() => remove(index)}>
            <Trash2 aria-hidden /> Remove {config.noun} {index + 1}
          </Button>
        </fieldset>
      ))}
      {typeof form.formState.errors.items?.message === "string" && (
        <p role="alert" className="text-sm text-destructive">
          {form.formState.errors.items.message}
        </p>
      )}
      <Button
        type="button"
        variant="outline"
        className="h-11 self-start"
        disabled={fields.length >= config.limit}
        onClick={() => append({ ...config.blank })}
      >
        <Plus aria-hidden /> Add {config.noun}
      </Button>
      <SaveBar saving={form.formState.isSubmitting} saved={saved} error={formError} />
    </form>
  );
}

function SkillsEditor({ profile }: { profile: PublicProfile }) {
  const save = useReplaceSection("skills");
  const [skills, setSkills] = useState<string[]>(profile.skills);
  const [draft, setDraft] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  function add() {
    const value = draft.trim();
    if (!value) return;
    const parsed = skillsSchema.safeParse({ items: [...skills, value] });
    if (!parsed.success) {
      setProblem(parsed.error.issues[0].message);
      return;
    }
    if (!skills.some((s) => s.toLowerCase() === value.toLowerCase())) setSkills([...skills, value]);
    setDraft("");
    setProblem(null);
    setSaved(false);
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    setSaved(false);
    setSaving(true);
    try {
      await save.mutateAsync({ items: skills });
      setSaved(true);
    } catch (e) {
      setFormError(friendlyMessage(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="skill-draft">Add a skill</Label>
        <div className="flex gap-2">
          <Input
            id="skill-draft"
            value={draft}
            maxLength={40}
            aria-invalid={problem ? true : undefined}
            aria-describedby={problem ? "skill-draft-error" : undefined}
            className="h-12 text-base"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <Button type="button" variant="outline" className="h-12" onClick={add}>
            <Plus aria-hidden /> Add
          </Button>
        </div>
        {problem && (
          <p id="skill-draft-error" className="text-sm text-destructive">
            {problem}
          </p>
        )}
      </div>
      {skills.length === 0 ? (
        <p className="text-sm text-muted-foreground">No skills yet. Up to 50, 40 characters each.</p>
      ) : (
        <ul className="flex flex-wrap gap-2" aria-label="Your skills">
          {skills.map((s) => (
            <li key={s} className="flex items-center gap-1 rounded-full border border-border py-1 pr-1 pl-3 text-sm">
              {s}
              <button
                type="button"
                aria-label={`Remove ${s}`}
                className="grid size-8 place-items-center rounded-full outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/60"
                onClick={() => {
                  setSkills(skills.filter((x) => x !== s));
                  setSaved(false);
                }}
              >
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <SaveBar saving={saving} saved={saved} error={formError} />
    </form>
  );
}

/** Edits one profile list and saves it with the matching `PUT`, replacing the whole list. */
export function EditListForm({ section, profile }: { section: "experience" | "education" | "skills" | "portfolio"; profile: PublicProfile }) {
  return section === "skills" ? <SkillsEditor profile={profile} /> : <ListEditor section={section} profile={profile} />;
}
