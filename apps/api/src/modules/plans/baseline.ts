import type { GapItem } from "@careerpath/contracts";
import type { PlanContext, Scope } from "./context";
import { isSeniorProfile, type PlanDraft } from "./validate";

const EFFORT = { missing: 16, transferable: 8, optional: 8 };

type Unit = { skillId: number; label: string; hours: number; transferable: boolean };

function pick(item: GapItem, scope: Scope): { skillId: number; label: string } | null {
  const option = item.options.find((o) => scope.allowed.has(o.skillId));
  return option ? { skillId: option.skillId, label: option.label } : null;
}

function seniorTasksFor(u: Unit, part: number): string[] {
  if (u.transferable)
    return part === 0
      ? [
          `Port a piece of your own past work to ${u.label} and compare it with what you used before.`,
        ]
      : [`Use ${u.label} on real work and write down where it differs from what you know.`];
  if (part === 0)
    return [`Apply ${u.label} to a real project you own and note how it fits your current stack.`];
  if (part === 1)
    return [`Bring the ${u.label} work up to the standard your team would review and ship.`];
  return [`Review someone else's ${u.label} work, or write a short team guide to using it well.`];
}

function tasksFor(u: Unit, part: number, senior: boolean): string[] {
  if (senior) return seniorTasksFor(u, part);
  if (u.transferable)
    return part === 0
      ? [`Map what you already know onto ${u.label} and rebuild a small past exercise in it.`]
      : [`Use ${u.label} instead of what you know on a real task, and note the differences.`];
  if (part === 0)
    return [
      `Work through the fundamentals of ${u.label}.`,
      `Write small exercises that use each core feature of ${u.label}.`,
    ];
  if (part === 1) return [`Build a small practice project that uses ${u.label}.`];
  return [`Extend the ${u.label} project with something the target role would need.`];
}

export async function baselinePlan(ctx: PlanContext, scope: Scope): Promise<PlanDraft> {
  const { weeks: maxWeeks, hoursPerWeek } = ctx.input;
  const senior = isSeniorProfile(ctx);
  const gap = await ctx.gap(ctx.target.slug);
  const open = gap.items
    .filter((i) => i.status !== "met")
    .sort((a, b) => b.importance - a.importance || a.label.localeCompare(b.label));
  const essential = open.filter((i) => i.relation === "essential");
  const optional = open.filter((i) => i.relation === "optional" && i.importance >= 0.4);

  const units: Unit[] = [];
  for (const item of [...essential, ...optional]) {
    const option = pick(item, scope);
    if (!option) continue;
    const transferable = item.status === "transferable";
    const hours =
      item.relation === "optional"
        ? EFFORT.optional
        : transferable
          ? EFFORT.transferable
          : EFFORT.missing;
    units.push({ ...option, hours, transferable });
  }

  const capacity = maxWeeks * hoursPerWeek;
  const scheduled: Unit[] = [];
  const deferred: PlanDraft["deferred"] = [];
  let used = 0;
  for (const u of units) {
    if (used + u.hours <= capacity) {
      scheduled.push(u);
      used += u.hours;
    } else if (essential.some((i) => i.options.some((o) => o.skillId === u.skillId))) {
      deferred.push({
        skillId: u.skillId,
        reason: `Does not fit in ${maxWeeks} weeks at ${hoursPerWeek} hours a week; plan it next.`,
      });
    }
  }

  const weeks: PlanDraft["weeks"] = [];
  const parts = new Map<number, number>();
  let week: { hours: number; units: Map<number, Unit> } = { hours: 0, units: new Map() };
  const flush = () => {
    if (week.units.size === 0) return;
    const list = [...week.units.values()];
    weeks.push({
      week: weeks.length + 1,
      title: list.map((u) => u.label).join(" and "),
      hours: Math.round(week.hours * 10) / 10,
      skillIds: list.map((u) => u.skillId),
      tasks: list.flatMap((u) => {
        const part = parts.get(u.skillId) ?? 0;
        parts.set(u.skillId, part + 1);
        return tasksFor(u, part, senior);
      }),
    });
    week = { hours: 0, units: new Map() };
  };
  for (const u of scheduled) {
    let left = u.hours;
    while (left > 0) {
      const room = hoursPerWeek - week.hours;
      const take = Math.min(room, left);
      week.hours += take;
      week.units.set(u.skillId, u);
      left -= take;
      if (week.hours >= hoursPerWeek) flush();
    }
  }
  flush();
  const best = ctx.paths.items[0];
  const path = best
    ? best.steps.map((s) => s.slug)
    : ctx.from.slug === ctx.target.slug
      ? [ctx.target.slug]
      : [ctx.from.slug, ctx.target.slug];
  return {
    summary:
      weeks.length === 0
        ? `You already have every essential skill for ${ctx.target.title}; the next step is experience in the role.`
        : `${weeks.length} weeks toward ${ctx.target.title}: the missing essential skills first, most important first${deferred.length ? `, with ${deferred.length} left for later` : ""}.`,
    path,
    weeks: weeks.slice(0, maxWeeks),
    deferred,
  };
}
