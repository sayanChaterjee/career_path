import { and, desc, eq, inArray, lt } from "drizzle-orm";
import { plans, resumes, type Database } from "@careerpath/db";
import type {
  Plan,
  PlanBody,
  PlanIssue,
  PlanMode,
  PlanStatus,
  PlanUsage,
  Seniority,
} from "@careerpath/contracts";

export type NewPlan = {
  resumeId: string;
  ownerHash: string;
  mode: PlanMode;
  fromRole: string | null;
  targetRole: string;
  weeks: number;
  hoursPerWeek: number;
  parentId?: string | null;
  message?: string | null;
};

type Row = typeof plans.$inferSelect;

function view(row: Row, skillsAt: Date | null = null): Plan {
  return {
    id: row.id,
    resumeId: row.resumeId,
    parentId: row.parentId,
    message: row.message,
    status: row.status,
    step: row.step,
    mode: row.mode,
    degraded: row.degraded,
    upgradeAt: row.upgradeAt?.toISOString() ?? null,
    outdated: skillsAt !== null && skillsAt > row.createdAt,
    from: row.fromRole,
    target: row.targetRole,
    weeks: row.weeks,
    hoursPerWeek: row.hoursPerWeek,
    seniority: (row.seniority as Seniority | null) ?? null,
    plan: (row.plan as PlanBody | null) ?? null,
    issues: (row.issues as PlanIssue[]) ?? [],
    usage: (row.usage as PlanUsage | null) ?? null,
    error: row.errorCode !== null ? { code: row.errorCode, message: row.errorMessage ?? "" } : null,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

export function createPlanRepository(db: Database) {
  return {
    async insert(input: NewPlan): Promise<{ id: string; status: PlanStatus }> {
      const [row] = await db
        .insert(plans)
        .values(input)
        .returning({ id: plans.id, status: plans.status });
      return row!;
    },

    async forOwner(id: string, ownerHash: string): Promise<Plan | undefined> {
      const [row] = await db
        .select({ plan: plans, skillsAt: resumes.completedAt })
        .from(plans)
        .leftJoin(resumes, eq(resumes.id, plans.resumeId))
        .where(and(eq(plans.id, id), eq(plans.ownerHash, ownerHash)));
      return row ? view(row.plan, row.skillsAt) : undefined;
    },

    async hasRevisions(id: string): Promise<boolean> {
      const [row] = await db
        .select({ id: plans.id })
        .from(plans)
        .where(eq(plans.parentId, id))
        .limit(1);
      return Boolean(row);
    },

    async listForResume(resumeId: string, ownerHash: string) {
      const rows = await db
        .select({
          id: plans.id,
          parentId: plans.parentId,
          message: plans.message,
          status: plans.status,
          target: plans.targetRole,
          mode: plans.mode,
          createdAt: plans.createdAt,
        })
        .from(plans)
        .where(and(eq(plans.resumeId, resumeId), eq(plans.ownerHash, ownerHash)))
        .orderBy(desc(plans.createdAt))
        .limit(20);
      return rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
    },

    async loadForJob(id: string) {
      const [row] = await db.select().from(plans).where(eq(plans.id, id));
      return row;
    },

    async setStep(id: string, step: string, status: PlanStatus = "running") {
      await db
        .update(plans)
        .set({ status, step })
        .where(and(eq(plans.id, id), inArray(plans.status, ["queued", "running"])));
    },

    async complete(
      id: string,
      result: {
        seniority: Seniority | null;
        plan: PlanBody;
        issues: PlanIssue[];
        usage: PlanUsage;
        degraded: boolean;
        trace: unknown;
      },
    ) {
      await db
        .update(plans)
        .set({
          ...result,
          status: "succeeded",
          step: null,
          upgradeAt: null,
          completedAt: new Date(),
        })
        .where(eq(plans.id, id));
    },

    async overdueUpgrades(before: Date) {
      const rows = await db
        .select({ id: plans.id })
        .from(plans)
        .where(lt(plans.upgradeAt, before))
        .limit(50);
      return rows.map((r) => r.id);
    },

    async setUpgradeAt(id: string, at: Date | null) {
      await db.update(plans).set({ upgradeAt: at }).where(eq(plans.id, id));
    },

    async fail(id: string, code: string, message: string) {
      await db
        .update(plans)
        .set({
          status: "failed",
          step: null,
          errorCode: code,
          errorMessage: message.slice(0, 500),
          completedAt: new Date(),
        })
        .where(eq(plans.id, id));
    },
  };
}

export type PlanRepository = ReturnType<typeof createPlanRepository>;
