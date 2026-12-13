import { z } from "zod";

export const RoleFamily = z.enum([
  "engineering",
  "data",
  "infrastructure",
  "security",
  "quality",
  "design_product",
  "management",
]);

export const RoleSummary = z.object({
  slug: z.string(),
  title: z.string(),
  family: RoleFamily,
  level: z.number().int(),
  isEntryLevel: z.boolean(),
});
export type RoleSummary = z.infer<typeof RoleSummary>;

export const RoleList = z.object({ items: z.array(RoleSummary) });
export type RoleList = z.infer<typeof RoleList>;

export const SkillRef = z.object({ skillId: z.number().int(), label: z.string() });
export type SkillRef = z.infer<typeof SkillRef>;

export const Requirement = z.object({
  key: z.string(),
  label: z.string(),
  group: z.string().nullable(),
  relation: z.enum(["essential", "optional"]),
  importance: z.number(),
  options: z.array(SkillRef),
});
export type Requirement = z.infer<typeof Requirement>;

export const RoleDetail = RoleSummary.extend({
  description: z.string(),
  requirements: z.array(Requirement),
  practices: z.array(SkillRef.extend({ importance: z.number() })),
  next: z.array(RoleSummary.extend({ strength: z.number() })),
});
export type RoleDetail = z.infer<typeof RoleDetail>;

export const RequirementStatus = z.enum(["met", "transferable", "missing"]);
export type RequirementStatus = z.infer<typeof RequirementStatus>;

export const GapItem = Requirement.extend({
  status: RequirementStatus,
  credit: z.number(),
  evidence: z.array(SkillRef),
});
export type GapItem = z.infer<typeof GapItem>;

export const Gap = z.object({
  role: RoleSummary,
  readiness: z.number().min(0).max(1),
  essential: z.object({
    met: z.number().int(),
    transferable: z.number().int(),
    missing: z.number().int(),
  }),
  items: z.array(GapItem),
  practices: z.array(SkillRef.extend({ importance: z.number(), evidenced: z.boolean() })),
});
export type Gap = z.infer<typeof Gap>;

export const RoleFit = RoleSummary.extend({
  score: z.number(),
  readiness: z.number(),
  missingEssential: z.number().int(),
});
export type RoleFit = z.infer<typeof RoleFit>;

export const FitList = z.object({ items: z.array(RoleFit) });
export type FitList = z.infer<typeof FitList>;

export const NextRole = RoleSummary.extend({
  score: z.number(),
  readiness: z.number(),
  reach: z.number(),
  via: z.string().nullable(),
});
export type NextRole = z.infer<typeof NextRole>;

export const StartBasis = z.enum(["given", "title", "skills"]);
export type StartBasis = z.infer<typeof StartBasis>;

export const RoleCandidate = RoleSummary.extend({ score: z.number() });
export type RoleCandidate = z.infer<typeof RoleCandidate>;

export const SeniorityLevel = z.enum(["junior", "mid", "senior", "lead"]);
export type SeniorityLevel = z.infer<typeof SeniorityLevel>;

export const Seniority = z.object({
  level: SeniorityLevel.nullable(),
  years: z.number().nullable(),
  basis: z.enum(["experience", "experience_and_title", "title", "unknown"]),
});
export type Seniority = z.infer<typeof Seniority>;

export const CurrentRole = z.object({
  role: RoleSummary,
  basis: StartBasis,
  confident: z.boolean(),
  title: z.string().nullable(),
  seniority: Seniority,
  candidates: z.array(RoleCandidate),
});
export type CurrentRole = z.infer<typeof CurrentRole>;

export const NextRoles = z.object({
  from: RoleSummary,
  inferred: z.boolean(),
  basis: StartBasis,
  confident: z.boolean(),
  items: z.array(NextRole),
});
export type NextRoles = z.infer<typeof NextRoles>;

export const TransitionSource = z.enum([
  "onet_related",
  "shared_occupation",
  "esco_broader",
  "manual",
]);
export type TransitionSource = z.infer<typeof TransitionSource>;

export const PathStep = RoleSummary.extend({
  strength: z.number().nullable(),
  readiness: z.number().nullable(),
  sources: z.array(TransitionSource).default([]),
});

export const CareerPath = z.object({
  steps: z.array(PathStep),
  hops: z.number().int(),
  likelihood: z.number(),
  score: z.number(),
});
export type CareerPath = z.infer<typeof CareerPath>;

export const PathList = z.object({
  from: RoleSummary,
  to: RoleSummary,
  inferred: z.boolean(),
  basis: StartBasis,
  confident: z.boolean(),
  items: z.array(CareerPath),
});
export type PathList = z.infer<typeof PathList>;

export const PathQuery = z.object({
  from: z.string().min(1).max(80),
  to: z.string().min(1).max(80),
});

export const PersonalPathQuery = z.object({
  from: z.string().min(1).max(80).optional(),
  to: z.string().min(1).max(80),
});

export const GapQuery = z.object({ role: z.string().min(1).max(80) });

export const NextRolesQuery = z.object({ from: z.string().min(1).max(80).optional() });
