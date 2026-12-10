import { z } from "zod";
import type { PlanBody, PlanIssue } from "@careerpath/contracts";
import type { PlanContext, Scope } from "./context";

export const PlanDraft = z.object({
  summary: z.string().max(800),
  path: z.array(z.string().max(80)).max(6),
  weeks: z
    .array(
      z.object({
        week: z.number().int(),
        title: z.string().max(120),
        hours: z.number(),
        skillIds: z.array(z.number().int()).max(6),
        tasks: z.array(z.string().max(300)).max(6),
      }),
    )
    .max(30),
  deferred: z.array(z.object({ skillId: z.number().int(), reason: z.string().max(200) })).max(40),
});
export type PlanDraft = z.infer<typeof PlanDraft>;

export const PlanDraftShape = z.object({
  summary: z.string(),
  path: z.array(z.string()),
  weeks: z.array(
    z.object({
      week: z.number().int(),
      title: z.string(),
      hours: z.number(),
      skillIds: z.array(z.number().int()),
      tasks: z.array(z.string()),
    }),
  ),
  deferred: z.array(z.object({ skillId: z.number().int(), reason: z.string() })),
});

export function parseDraft(
  input: unknown,
): { draft: PlanDraft; issues: [] } | { draft: null; issues: PlanIssue[] } {
  const parsed = PlanDraft.safeParse(input);
  if (parsed.success) return { draft: parsed.data, issues: [] };
  return {
    draft: null,
    issues: parsed.error.issues.slice(0, 5).map((i) => ({
      code: "schema",
      message: `${i.path.join(".") || "plan"}: ${i.message}`,
    })),
  };
}

export const MIN_HOURS = { missing: 6, transferable: 3 };

export function skillHours(weeks: PlanDraft["weeks"]): Map<number, number> {
  const hours = new Map<number, number>();
  for (const w of weeks) {
    const ids = [...new Set(w.skillIds)];
    for (const id of ids) hours.set(id, (hours.get(id) ?? 0) + w.hours / ids.length);
  }
  return hours;
}

const LINK = /https?:\/\/|www\.|\b[a-z0-9-]+\.(com|org|io|dev|net)\b/i;
const BEGINNER =
  /\b(fundamentals?|basics?|beginners?|introduct(ion|ory)|hello[- ]world|getting started|tutorials?|syntax)\b|\b(small|simple|toy) ([\w.]+ ){0,2}(script|program|exercises?)\b/i;

export const isSeniorProfile = (ctx: Pick<PlanContext, "profile">) =>
  ctx.profile.seniority?.level === "senior" || ctx.profile.seniority?.level === "lead";

export type Validation = { issues: PlanIssue[]; body: PlanBody | null };

export function validatePlan(draft: PlanDraft, ctx: PlanContext, scope: Scope): Validation {
  const issues: PlanIssue[] = [];
  const issue = (code: string, message: string) => issues.push({ code, message });
  const { weeks: maxWeeks, hoursPerWeek } = ctx.input;
  const senior = isSeniorProfile(ctx);

  const path = draft.path;
  if (path.length === 0) {
    issue("path_invalid", "path is empty; give the role slugs from the start role to the target");
  } else {
    if (path[0] !== ctx.from.slug)
      issue("path_invalid", `path must start at the current role "${ctx.from.slug}"`);
    if (path[path.length - 1] !== ctx.target.slug)
      issue("path_invalid", `path must end at the target role "${ctx.target.slug}"`);
    const direct = ctx.paths.items.length === 0 && path.length === 2;
    for (let i = 1; i < path.length && !direct; i++) {
      if (!ctx.moves.has(`${path[i - 1]}>${path[i]}`))
        issue(
          "path_invalid",
          `"${path[i - 1]}" → "${path[i]}" is not a known career move; use a path from get_paths`,
        );
    }
  }

  if (draft.weeks.length === 0 && scope.required.length > 0)
    issue("no_weeks", "the plan has no weeks");
  if (draft.weeks.length > maxWeeks)
    issue("too_many_weeks", `the plan has ${draft.weeks.length} weeks; the limit is ${maxWeeks}`);
  draft.weeks.forEach((w, i) => {
    if (w.week !== i + 1) issue("week_numbers", `weeks must be numbered 1, 2, 3… in order`);
    if (w.hours <= 0 || w.hours > hoursPerWeek * 1.1)
      issue("hours", `week ${w.week} has ${w.hours} hours; the budget is ${hoursPerWeek} a week`);
    if (w.skillIds.length === 0) issue("empty_week", `week ${w.week} has no skills`);
    if (w.tasks.length === 0) issue("empty_week", `week ${w.week} has no tasks`);
    for (const t of w.tasks) {
      if (LINK.test(t))
        issue("link", `week ${w.week}: tasks must not contain links or website names`);
      if (senior && BEGINNER.test(t))
        issue(
          "too_basic",
          `week ${w.week}: "${t.slice(0, 80)}" is a beginner task, but the person is ${ctx.profile.seniority!.level}. Give work at their level: design, build to production standard, migrate, operate or review`,
        );
    }
    for (const id of w.skillIds) {
      if (scope.known.has(id))
        issue(
          "already_known",
          `week ${w.week}: skill ${id} is already known or belongs to a requirement the person already meets`,
        );
      else if (!scope.allowed.has(id))
        issue(
          "unknown_skill",
          `week ${w.week}: skill ${id} is not a missing skill from get_gap for the path's roles`,
        );
    }
  });

  for (const [id, hours] of skillHours(draft.weeks)) {
    const info = scope.allowed.get(id);
    if (!info || scope.known.has(id)) continue;
    const min = info.transferable ? MIN_HOURS.transferable : MIN_HOURS.missing;
    if (hours < min - 0.01)
      issue(
        "too_few_hours",
        `skill ${id} ("${info.label}") gets ${Math.round(hours * 10) / 10} hours; it needs at least ${min} (${info.transferable ? "transferable" : "missing"}). Give it more hours or defer it`,
      );
  }

  const deferredIds = new Set<number>();
  for (const d of draft.deferred) {
    if (!scope.allowed.has(d.skillId))
      issue("unknown_skill", `deferred skill ${d.skillId} is not a missing skill from get_gap`);
    deferredIds.add(d.skillId);
  }

  const scheduled = new Set(draft.weeks.flatMap((w) => w.skillIds));
  for (const r of scope.required) {
    const covered = r.options.some((id) => scheduled.has(id) || deferredIds.has(id));
    if (!covered)
      issue(
        "missing_essential",
        `essential requirement "${r.label}" (skillIds ${r.options.join(", ")}) is neither scheduled nor deferred`,
      );
  }

  const unique = (list: PlanIssue[]) => [
    ...new Map(list.map((i) => [`${i.code}|${i.message}`, i])).values(),
  ];
  const finalIssues = unique(issues);
  if (finalIssues.length > 0) return { issues: finalIssues, body: null };

  const label = (id: number) => ({ skillId: id, label: scope.allowed.get(id)!.label });
  return {
    issues: [],
    body: {
      summary: draft.summary.trim(),
      path: path.map((slug) => ctx.roles.get(slug)!),
      weeks: draft.weeks.map((w) => ({
        week: w.week,
        title: w.title.trim(),
        hours: w.hours,
        skills: [...new Set(w.skillIds)].map(label),
        tasks: w.tasks.map((t) => t.trim()).filter(Boolean),
      })),
      deferred: draft.deferred.map((d) => ({ ...label(d.skillId), reason: d.reason.trim() })),
    },
  };
}

const SALVAGEABLE = new Set(["missing_essential", "too_few_hours"]);

export function autoDefer(
  draft: PlanDraft,
  issues: PlanIssue[],
  ctx: PlanContext,
  scope: Scope,
): { draft: PlanDraft; deferred: number } | null {
  if (issues.length === 0 || !issues.every((i) => SALVAGEABLE.has(i.code))) return null;
  const hours = skillHours(draft.weeks);
  const short = new Set<number>();
  for (const [id, h] of hours) {
    const info = scope.allowed.get(id);
    if (info && h < (info.transferable ? MIN_HOURS.transferable : MIN_HOURS.missing) - 0.01)
      short.add(id);
  }
  const weeks = draft.weeks
    .map((w) => ({ ...w, skillIds: w.skillIds.filter((id) => !short.has(id)) }))
    .filter((w) => w.skillIds.length > 0)
    .map((w, i) => ({ ...w, week: i + 1 }));
  const deferred = [...draft.deferred];
  const deferredIds = new Set(deferred.map((d) => d.skillId));
  const scheduled = new Set(weeks.flatMap((w) => w.skillIds));
  let added = 0;
  for (const r of scope.required) {
    if (r.options.some((id) => scheduled.has(id) || deferredIds.has(id))) continue;
    const id = r.options[0]!;
    deferred.push({ skillId: id, reason: "Not covered by this plan; plan it next." });
    deferredIds.add(id);
    added++;
  }
  const next = { ...draft, weeks, deferred };
  return validatePlan(next, ctx, scope).issues.length === 0
    ? { draft: next, deferred: added }
    : null;
}
