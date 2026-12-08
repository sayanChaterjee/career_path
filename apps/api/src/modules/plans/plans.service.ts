import type { PlanAccepted, PlanMode, PlanRequest, PlanRevision } from "@careerpath/contracts";
import { AppError } from "../../lib/errors";
import type { CareerService } from "../career/career.service";
import type { ResumeRepository } from "../resumes/resumes.repository";
import type { NewPlan, PlanRepository } from "./plans.repository";
import { reviseBudget } from "./revision";

export type PlanServiceDeps = {
  plans: PlanRepository;
  resumes: ResumeRepository;
  career: CareerService;
  enqueue: (planId: string) => Promise<void>;
  defaultMode: PlanMode;
};

export function createPlanService({
  plans,
  resumes,
  career,
  enqueue,
  defaultMode,
}: PlanServiceDeps) {
  async function queue(input: NewPlan): Promise<PlanAccepted> {
    const row = await plans.insert(input);
    try {
      await enqueue(row.id);
    } catch {
      await plans.fail(row.id, "queue_unavailable", "Could not queue the plan");
      throw new AppError(503, "queue_unavailable", "The planner is unavailable, try again soon");
    }
    const base = `/api/resumes/${input.resumeId}/plans/${row.id}`;
    return { id: row.id, status: row.status, links: { self: base, events: `${base}/events` } };
  }

  return {
    async list(resumeId: string, ownerHash: string) {
      if (!(await resumes.statusForOwner(resumeId, ownerHash)))
        throw new AppError(404, "not_found", "Resume not found");
      return { items: await plans.listForResume(resumeId, ownerHash) };
    },

    async create(resumeId: string, ownerHash: string, input: PlanRequest): Promise<PlanAccepted> {
      const resume = await resumes.statusForOwner(resumeId, ownerHash);
      if (!resume) throw new AppError(404, "not_found", "Resume not found");
      if (resume.status !== "succeeded")
        throw new AppError(
          409,
          "resume_not_ready",
          `Resume is ${resume.status}, not processed yet`,
        );
      await career.role(input.target);
      if (input.from) await career.role(input.from);
      return queue({
        resumeId,
        ownerHash,
        mode: defaultMode,
        fromRole: input.from ?? null,
        targetRole: input.target,
        weeks: input.weeks,
        hoursPerWeek: input.hoursPerWeek,
      });
    },

    async revise(
      resumeId: string,
      planId: string,
      ownerHash: string,
      input: PlanRevision,
    ): Promise<PlanAccepted> {
      const parent = await plans.forOwner(planId, ownerHash);
      if (!parent || parent.resumeId !== resumeId)
        throw new AppError(404, "not_found", "Plan not found");
      if (parent.status !== "succeeded" || !parent.plan)
        throw new AppError(
          409,
          "plan_not_ready",
          "Wait for this plan to finish before revising it",
        );
      return queue({
        resumeId,
        ownerHash,
        mode: parent.mode,
        fromRole: parent.from,
        targetRole: parent.target,
        ...reviseBudget(parent, input),
        parentId: parent.id,
        message: input.message,
      });
    },
  };
}

export type PlanService = ReturnType<typeof createPlanService>;
