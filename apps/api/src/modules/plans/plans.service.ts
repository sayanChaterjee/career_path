import type { PlanAccepted, PlanMode, PlanRequest } from "@careerpath/contracts";
import { AppError } from "../../lib/errors";
import type { CareerService } from "../career/career.service";
import type { ResumeRepository } from "../resumes/resumes.repository";
import type { PlanRepository } from "./plans.repository";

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
  return {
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
      const row = await plans.insert({
        resumeId,
        ownerHash,
        mode: defaultMode,
        fromRole: input.from ?? null,
        targetRole: input.target,
        weeks: input.weeks,
        hoursPerWeek: input.hoursPerWeek,
      });
      try {
        await enqueue(row.id);
      } catch {
        await plans.fail(row.id, "queue_unavailable", "Could not queue the plan");
        throw new AppError(503, "queue_unavailable", "The planner is unavailable, try again soon");
      }
      const base = `/api/resumes/${resumeId}/plans/${row.id}`;
      return { id: row.id, status: row.status, links: { self: base, events: `${base}/events` } };
    },
  };
}

export type PlanService = ReturnType<typeof createPlanService>;
