import { z } from "zod";

export const ResumeStatus = z.enum([
  "queued",
  "parsing",
  "extracting",
  "matching",
  "succeeded",
  "failed",
]);
export type ResumeStatus = z.infer<typeof ResumeStatus>;

export const TERMINAL_STATUSES: readonly ResumeStatus[] = ["succeeded", "failed"];

export const ResumeTextInput = z.object({
  text: z.string().trim().min(200).max(60_000),
});
export type ResumeTextInput = z.infer<typeof ResumeTextInput>;

export const ResumeCreated = z.object({
  id: z.uuid(),
  status: ResumeStatus,
  duplicate: z.boolean(),
  links: z.object({ self: z.string(), events: z.string() }),
});
export type ResumeCreated = z.infer<typeof ResumeCreated>;

export const ResumeSkill = z.object({
  skillId: z.number().int().nullable(),
  label: z.string().nullable(),
  kind: z.enum(["skill", "knowledge", "technology"]).nullable(),
  mention: z.string(),
  evidence: z.string(),
  evidenceStart: z.number().int().nullable(),
  section: z.string(),
  explicit: z.boolean(),
  source: z.enum(["llm", "keyword"]),
  matchTier: z.enum(["alias", "trigram", "vector", "none"]),
  confidence: z.number().min(0).max(1),
});
export type ResumeSkill = z.infer<typeof ResumeSkill>;

export const ResumeExperience = z.object({
  position: z.number().int(),
  title: z.string(),
  organization: z.string().nullable(),
  startDate: z.string().nullable(),
  endDate: z.string().nullable(),
  isCurrent: z.boolean(),
});
export type ResumeExperience = z.infer<typeof ResumeExperience>;

export const ResumeView = z.object({
  id: z.uuid(),
  status: ResumeStatus,
  sourceType: z.enum(["pdf", "docx", "text"]),
  mode: z.enum(["llm", "keyword", "hybrid"]).nullable(),
  degraded: z.boolean(),
  upgradeAt: z.string().nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
  expiresAt: z.string(),
  skills: z.array(ResumeSkill),
  unmatched: z.array(ResumeSkill),
  experiences: z.array(ResumeExperience),
});
export type ResumeView = z.infer<typeof ResumeView>;

export const ResumeSummary = z.object({
  id: z.uuid(),
  status: ResumeStatus,
  createdAt: z.string(),
});
export const ResumeList = z.object({ items: z.array(ResumeSummary) });
export type ResumeList = z.infer<typeof ResumeList>;

export const ResumeEvent = z.object({
  id: z.uuid(),
  status: ResumeStatus,
  error: z.object({ code: z.string(), message: z.string() }).nullable().optional(),
});
export type ResumeEvent = z.infer<typeof ResumeEvent>;
