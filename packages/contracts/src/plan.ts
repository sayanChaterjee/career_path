import { z } from "zod";
import { RoleSummary, Seniority, SkillRef } from "./career";

const Slug = z.string().regex(/^[a-z0-9-]{1,80}$/);

export const PlanStatus = z.enum(["queued", "running", "succeeded", "failed"]);
export type PlanStatus = z.infer<typeof PlanStatus>;

export const PlanMode = z.enum(["agent", "oneshot", "baseline", "draft"]);
export type PlanMode = z.infer<typeof PlanMode>;

export const PlanRequest = z.object({
  target: Slug,
  from: Slug.optional(),
  weeks: z.number().int().min(2).max(26).default(12),
  hoursPerWeek: z.number().int().min(2).max(40).default(8),
});
export type PlanRequest = z.infer<typeof PlanRequest>;

export const PlanRevision = z.object({
  message: z.string().trim().min(1).max(500),
  weeks: z.number().int().min(2).max(26).optional(),
  hoursPerWeek: z.number().int().min(2).max(40).optional(),
});
export type PlanRevision = z.infer<typeof PlanRevision>;

export const PlanWeek = z.object({
  week: z.number().int().min(1),
  title: z.string(),
  hours: z.number(),
  skills: z.array(SkillRef),
  tasks: z.array(z.string()),
});
export type PlanWeek = z.infer<typeof PlanWeek>;

export const PlanBody = z.object({
  summary: z.string(),
  path: z.array(RoleSummary),
  weeks: z.array(PlanWeek),
  deferred: z.array(SkillRef.extend({ reason: z.string() })),
});
export type PlanBody = z.infer<typeof PlanBody>;

export const PlanIssue = z.object({ code: z.string(), message: z.string() });
export type PlanIssue = z.infer<typeof PlanIssue>;

export const PlanUsage = z.object({
  llmCalls: z.number().int(),
  toolCalls: z.number().int(),
  repairs: z.number().int(),
  inputTokens: z.number().int(),
  outputTokens: z.number().int(),
  autoDeferred: z.number().int().default(0),
  costUsd: z.number().default(0),
});
export type PlanUsage = z.infer<typeof PlanUsage>;

export const Plan = z.object({
  id: z.uuid(),
  resumeId: z.uuid(),
  parentId: z.uuid().nullable(),
  message: z.string().nullable(),
  status: PlanStatus,
  step: z.string().nullable(),
  mode: PlanMode,
  degraded: z.boolean(),
  upgradeAt: z.string().nullable(),
  outdated: z.boolean().default(false),
  from: z.string().nullable(),
  target: z.string(),
  weeks: z.number().int(),
  hoursPerWeek: z.number().int(),
  seniority: Seniority.nullable(),
  plan: PlanBody.nullable(),
  issues: z.array(PlanIssue),
  usage: PlanUsage.nullable(),
  error: z.object({ code: z.string(), message: z.string() }).nullable(),
  createdAt: z.string(),
  completedAt: z.string().nullable(),
});
export type Plan = z.infer<typeof Plan>;

export const PlanAccepted = z.object({
  id: z.uuid(),
  status: PlanStatus,
  links: z.object({ self: z.string(), events: z.string() }),
});
export type PlanAccepted = z.infer<typeof PlanAccepted>;

export const PlanList = z.object({
  items: z.array(
    Plan.pick({
      id: true,
      parentId: true,
      message: true,
      status: true,
      target: true,
      mode: true,
      createdAt: true,
    }),
  ),
});
export type PlanList = z.infer<typeof PlanList>;
