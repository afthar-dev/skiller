import type { paths } from "@/lib/api";

type Json<T> = T extends { content: { "application/json": infer B } } ? B : never;

/** `GET /v1/profiles/{handle}`: the public view only. */
export type PublicProfile = Json<paths["/v1/profiles/{handle}"]["get"]["responses"][200]>;
export type OwnProfile = Json<paths["/v1/me/profile"]["patch"]["responses"][200]>;
export type ProfileSummary = Json<paths["/v1/profiles/{handle}/followers"]["get"]["responses"][200]>["items"][number];

export type ProfileSection = "experience" | "education" | "skills" | "portfolio";

export type SectionBody = {
  experience: paths["/v1/me/experience"]["put"]["requestBody"]["content"]["application/json"];
  education: paths["/v1/me/education"]["put"]["requestBody"]["content"]["application/json"];
  skills: paths["/v1/me/skills"]["put"]["requestBody"]["content"]["application/json"];
  portfolio: paths["/v1/me/portfolio"]["put"]["requestBody"]["content"]["application/json"];
};

export type ProfilePatch = paths["/v1/me/profile"]["patch"]["requestBody"]["content"]["application/json"];
